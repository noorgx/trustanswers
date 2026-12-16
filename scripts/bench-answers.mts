// Answer pipeline throughput (retrieve + draft + checks + usage + write) at several worker
// concurrencies, on the eval database. Usage: tsx --env-file=.env scripts/bench-answers.mts [n] [c1,c2,...]
process.env.DATABASE_URL = process.env.EVAL_DATABASE_URL ?? "postgresql://app:app_local_only@127.0.0.1:54460/trustanswers_eval";
const { readFileSync } = await import("node:fs");
const { eq } = await import("drizzle-orm");
const { db, pool } = await import("../src/db/client");
const { questionnaires, questions, subscriptions } = await import("../src/db/schema");
const { answerQuestion, normHash } = await import("../src/server/answers/service");

const ORG = "eval-northwind";
const n = Number(process.argv[2] ?? 40);
const levels = (process.argv[3] ?? "1,4,8").split(",").map(Number);
const dataset: { question: string }[] = JSON.parse(readFileSync("evals/dataset.json", "utf8"));
// Paid plan so the allowance never stops the benchmark.
await db.insert(subscriptions).values({ orgId: ORG, plan: "business", status: "active", seats: 50, periodStart: new Date() }).onConflictDoUpdate({ target: subscriptions.orgId, set: { plan: "business", status: "active", seats: 50 } });

const results = [];
for (const c of levels) {
  const [qn] = await db.insert(questionnaires).values({ orgId: ORG, title: `bench c=${c}`, customer: "bench", status: "answering" }).returning();
  const rows = await db
    .insert(questions)
    .values(Array.from({ length: n }, (_, i) => ({ questionnaireId: qn.id, orgId: ORG, ord: i + 1, text: dataset[i % dataset.length].question, normHash: normHash(`${dataset[i % dataset.length].question} ${c}-${i}`) })))
    .returning({ id: questions.id });
  const ids = rows.map((r) => r.id);
  const lat: number[] = [];
  const t0 = Date.now();
  let next = 0;
  await Promise.all(Array.from({ length: c }, async () => {
    while (next < ids.length) {
      const id = ids[next++];
      const s = Date.now();
      await answerQuestion(id);
      lat.push(Date.now() - s);
    }
  }));
  const secs = (Date.now() - t0) / 1000;
  lat.sort((a, b) => a - b);
  results.push({ concurrency: c, questions: n, seconds: Math.round(secs * 10) / 10, per_minute: Math.round((n / secs) * 60), p50_ms: lat[Math.floor(n / 2)], p95_ms: lat[Math.floor(n * 0.95)] });
  await db.delete(questionnaires).where(eq(questionnaires.id, qn.id));
}
console.log(JSON.stringify(results, null, 1));
await pool.end();
