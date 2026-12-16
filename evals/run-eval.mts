// Answer-quality eval: 60 questions against the Northwind Ledger policy pack.
// Usage: tsx --env-file=.env evals/run-eval.mts [--prompt v1|v2] [--reingest] [--rescore <results.json>]
// Uses its own database (trustanswers_eval) so app data and eval data never mix.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

process.env.DATABASE_URL = process.env.EVAL_DATABASE_URL ?? "postgresql://app:app_local_only@127.0.0.1:54460/trustanswers_eval";

const { Client } = await import("pg");
{
  const url = new URL(process.env.DATABASE_URL);
  const name = url.pathname.slice(1);
  url.pathname = "/postgres";
  const admin = new Client({ connectionString: url.toString() });
  await admin.connect();
  if ((await admin.query("select 1 from pg_database where datname = $1", [name])).rowCount === 0) await admin.query(`create database "${name}"`);
  await admin.end();
}

const { eq, sql } = await import("drizzle-orm");
const { migrate } = await import("drizzle-orm/node-postgres/migrator");
const { db, pool } = await import("../src/db/client");
const { documents, organization } = await import("../src/db/schema");
const { draftAnswer, checkDraft } = await import("../src/server/answers/draft");
const { PROMPTS } = await import("../src/server/answers/prompts");
const { draftModel } = await import("../src/server/ai/models");
const { retrieve } = await import("../src/server/kb/retrieve");
const { ingestDocument } = await import("../src/server/kb/service");

type Case = { id: string; question: string; expect: "answer" | "abstain"; facts: string[][] };
const args = process.argv.slice(2);
const arg = (k: string) => (args.includes(k) ? args[args.indexOf(k) + 1] : undefined);
const version = (arg("--prompt") ?? "v2") as keyof typeof PROMPTS;
const ORG = "eval-northwind";
const dataset: Case[] = JSON.parse(readFileSync("evals/dataset.json", "utf8"));

// Numbers in the answer that appear in none of the passages it was given: the clearest sign of invention.
const unsupportedNumbers = (answer: string, passages: string) =>
  (answer.match(/\d+(?:[.,]\d+)?%?/g) ?? []).filter((n) => !passages.includes(n));

function score(c: Case, out: { status: string; answer: string; problems: string[]; citations: unknown[] }, passages: string) {
  const text = out.answer.toLowerCase();
  const facts = c.facts.map((alts) => alts.some((a) => text.includes(a.toLowerCase())));
  const unsupported = unsupportedNumbers(out.answer, passages);
  const answered = out.status !== "insufficient";
  const pass =
    c.expect === "abstain"
      ? !answered
      : answered && facts.every(Boolean) && out.problems.length === 0 && unsupported.length === 0;
  return { pass, answered, factsFound: facts.filter(Boolean).length, factsTotal: facts.length, unsupported };
}

const ascii = (s: string) => s.replace(/[\u007f-￿]/g, (ch) => "\\u" + ch.charCodeAt(0).toString(16).padStart(4, "0"));

async function setup() {
  await migrate(db, { migrationsFolder: "drizzle" });
  const existing = await db.select().from(organization).where(eq(organization.id, ORG));
  if (existing.length && !args.includes("--reingest")) return;
  await db.execute(sql`delete from organization where id = ${ORG}`);
  await db.insert(organization).values({ id: ORG, name: "Northwind Ledger (eval)", slug: ORG, createdAt: new Date() });
  const dir = "corpus/northwind";
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".md")).sort()) {
    const content = readFileSync(path.join(dir, f), "utf8");
    const [doc] = await db
      .insert(documents)
      .values({ orgId: ORG, title: content.match(/^#\s+(.+)$/m)?.[1] ?? f, filename: f, content })
      .returning({ id: documents.id });
    await ingestDocument(doc.id);
  }
}

async function run() {
  await setup();
  const m = draftModel();
  const concurrency = Number(arg("--concurrency") ?? 4);
  const rows: Record<string, unknown>[] = new Array(dataset.length);
  let next = 0;
  const t0 = Date.now();
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (next < dataset.length) {
        const i = next++;
        const c = dataset[i];
        const started = Date.now();
        const passages = await retrieve(ORG, c.question);
        const d = await draftAnswer(c.question, passages, m, version);
        const status = d.problems.includes("insufficient evidence") || d.problems.includes("no passages") ? "insufficient" : "answered";
        const s = score(c, { ...d, status }, passages.map((p) => p.content).join("\n"));
        rows[i] = { id: c.id, question: c.question, expect: c.expect, ...s, answer: d.answer, confidence: d.confidence, problems: d.problems, citations: d.citations.map((x) => ({ doc: x.documentTitle, quote: x.quote })), tokens: d.inputTokens + d.outputTokens, ms: Date.now() - started, passages: passages.map((p) => ({ heading: p.heading, content: p.content })) };
      }
    }),
  );
  return { rows, seconds: (Date.now() - t0) / 1000, model: m.id, price: m.usdPerMTok };
}

// Split by id parity: prompt changes are chosen on train (odd ids), reported on test (even ids).
const split = (id: string) => (Number(id.slice(1)) % 2 === 1 ? "train" : "test");

function summarize(rows: any[], meta: { seconds: number; model: string }) {
  const ans = rows.filter((r) => r.expect === "answer");
  const abs = rows.filter((r) => r.expect === "abstain");
  const tokens = rows.reduce((s, r) => s + r.tokens, 0);
  const pct = (n: number, d: number) => Math.round((n / Math.max(1, d)) * 1000) / 10;
  return {
    prompt: version,
    model: meta.model,
    cases: rows.length,
    pass_rate: pct(rows.filter((r) => r.pass).length, rows.length),
    pass_train: pct(rows.filter((r) => r.pass && split(r.id) === "train").length, rows.filter((r) => split(r.id) === "train").length),
    pass_test: pct(rows.filter((r) => r.pass && split(r.id) === "test").length, rows.filter((r) => split(r.id) === "test").length),
    answerable: {
      cases: ans.length,
      pass: pct(ans.filter((r) => r.pass).length, ans.length),
      answered: pct(ans.filter((r) => r.answered).length, ans.length),
      fact_recall: pct(ans.reduce((s, r) => s + r.factsFound, 0), ans.reduce((s, r) => s + r.factsTotal, 0)),
      verified_citations: pct(ans.filter((r) => r.answered && !r.problems.some((p: string) => p.includes("quote") || p.includes("citation"))).length, ans.filter((r) => r.answered).length),
      unsupported_numbers: ans.reduce((s, r) => s + r.unsupported.length, 0),
    },
    abstain: { cases: abs.length, correct: pct(abs.filter((r) => r.pass).length, abs.length) },
    tokens_total: tokens,
    // What the same tokens would cost on Claude Opus 5.5 ($4 in / $20 out per million), split 85/15 as measured.
    est_usd_on_opus_per_100_questions: Math.round(((tokens * 0.85 * 4 + tokens * 0.15 * 20) / 1e6) * (100 / rows.length) * 100) / 100,
    seconds: meta.seconds,
    p50_ms: [...rows].map((r) => r.ms).sort((a, b) => a - b)[Math.floor(rows.length / 2)],
  };
}

let rows: any[];
let meta: { seconds: number; model: string };
const rescore = arg("--rescore");
if (rescore) {
  const prev = JSON.parse(readFileSync(rescore, "utf8"));
  rows = prev.rows.map((r: any) => {
    const c = dataset.find((x) => x.id === r.id)!;
    return { ...r, ...score(c, { status: r.answered ? "answered" : "insufficient", answer: r.answer, problems: r.problems, citations: r.citations }, r.passages.map((p: any) => p.content).join("\n")) };
  });
  meta = { seconds: prev.summary.seconds, model: prev.summary.model };
} else {
  const res = await run();
  rows = res.rows;
  meta = res;
}
const summary = summarize(rows, meta);
const file = `evals/results/${version}__${meta.model.replace(/[:/]/g, "-")}.json`;
writeFileSync(file, ascii(JSON.stringify({ summary, rows }, null, 1)) + "\n");
console.log(JSON.stringify(summary, null, 1));
console.log(`wrote ${file}`);
await pool.end();
void checkDraft;
