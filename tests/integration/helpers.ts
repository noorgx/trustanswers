import { createHash, randomUUID } from "node:crypto";
import http from "node:http";
import { MockEmbeddingModelV4, MockLanguageModelV4 } from "ai/test";
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";
import Stripe from "stripe";
import { db } from "@/db/client";
import { member, organization, subscriptions, user } from "@/db/schema";
import { setModelsForTests } from "@/server/ai/models";
import type { OrgContext } from "@/server/context";

export const SIM = process.env.STRIPE_API_BASE ?? "http://127.0.0.1:12112";

export async function ensureTestDatabase() {
  const url = new URL(process.env.DATABASE_URL!);
  const name = url.pathname.slice(1);
  url.pathname = "/postgres";
  const admin = new Client({ connectionString: url.toString() });
  await admin.connect();
  const exists = await admin.query("select 1 from pg_database where datname = $1", [name]);
  if (exists.rowCount === 0) await admin.query(`create database "${name}"`);
  await admin.end();
  await migrate(db, { migrationsFolder: "drizzle" });
}

export async function truncateAll() {
  await db.execute(sql`truncate table usage_ledger, stripe_events, subscriptions, chunks, documents, questions, questionnaires,
    events, audit_log, sent_emails, invitation, member, session, account, verification, organization, "user" cascade`);
}

// Deterministic embeddings: hashed bag of words, so passages sharing words with the query rank first.
function hashEmbed(text: string): number[] {
  const v = new Array(1024).fill(0);
  for (const w of text.toLowerCase().match(/[a-z0-9-]{3,}/g) ?? []) {
    const h = createHash("md5").update(w).digest();
    v[h.readUInt16LE(0) % 1024] += 1;
  }
  const n = Math.hypot(...v) || 1;
  return v.map((x) => x / n);
}

// The drafter quotes the first passage it was given, the way a careful model would.
export function useMockModels(over?: (passageText: string) => object) {
  const draft = new MockLanguageModelV4({
    doGenerate: async (opts) => {
      const prompt = JSON.stringify(opts.prompt);
      const first = /\[1\] [^\\]*\\n([^\\]+)/.exec(prompt)?.[1] ?? "";
      const quote = first.split(" ").slice(0, 6).join(" ");
      const body = over?.(first) ?? { status: "answered", answer: `Yes. ${first}`.slice(0, 300), confidence: 0.9, citations: [{ source: 1, quote }] };
      return {
        content: [{ type: "text", text: JSON.stringify(body) }],
        finishReason: { unified: "stop", raw: "stop" },
        usage: {
          inputTokens: { total: 400, noCache: 400, cacheRead: 0, cacheWrite: 0 },
          outputTokens: { total: 60, text: 60, reasoning: 0 },
        },
        warnings: [],
      };
    },
  });
  const embedding = new MockEmbeddingModelV4({
    maxEmbeddingsPerCall: 64,
    doEmbed: async ({ values }) => ({ embeddings: values.map(hashEmbed), warnings: [] }),
  });
  setModelsForTests({ draft: { id: "mock", model: draft, providerOptions: {}, usdPerMTok: { input: 0, output: 0 } }, embedding });
  return draft;
}

export async function makeOrg(name = "Northwind Ledger", members = 1): Promise<OrgContext> {
  const orgId = randomUUID();
  await db.insert(organization).values({ id: orgId, name, slug: `${name.toLowerCase().replace(/\W+/g, "-")}-${orgId.slice(0, 6)}`, createdAt: new Date() });
  await db.insert(subscriptions).values({ orgId });
  let owner = "";
  for (let i = 0; i < members; i++) {
    const userId = randomUUID();
    if (i === 0) owner = userId;
    await db.insert(user).values({ id: userId, name: `User ${i}`, email: `user${i}-${orgId.slice(0, 6)}@northwind.test`, emailVerified: true, createdAt: new Date(), updatedAt: new Date() });
    await db.insert(member).values({ id: randomUUID(), organizationId: orgId, userId, role: i === 0 ? "owner" : "member", createdAt: new Date() });
  }
  const [u] = await db.select().from(user).where(sql`id = ${owner}`);
  return { userId: owner, userEmail: u.email, userName: u.name, orgId, orgName: name, orgSlug: name, roles: ["owner"], isPlatformAdmin: false };
}

export async function addMember(orgId: string) {
  const userId = randomUUID();
  await db.insert(user).values({ id: userId, name: "New", email: `new-${userId.slice(0, 6)}@northwind.test`, emailVerified: true, createdAt: new Date(), updatedAt: new Date() });
  await db.insert(member).values({ id: randomUUID(), organizationId: orgId, userId, role: "member", createdAt: new Date() });
}

export const sim = {
  reset: () => fetch(`${SIM}/_sim/reset`, { method: "POST" }),
  state: async () => (await fetch(`${SIM}/_sim/state`)).json(),
  post: (path: string, body?: object) =>
    fetch(`${SIM}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) }),
  // What the customer does on Stripe's hosted Checkout page.
  pay: (checkoutUrl: string) => fetch(`${checkoutUrl.replace("localhost", "127.0.0.1")}/pay`, { method: "POST", redirect: "manual" }),
};

// A webhook receiver the simulator can reach from its container. It verifies signatures the
// same way the app route does and hands events to the test.
export async function webhookReceiver(onEvent: (e: Stripe.Event) => Promise<void>) {
  const stripe = new Stripe("sk_test_local_only");
  const server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", async () => {
      try {
        const event = stripe.webhooks.constructEvent(raw, String(req.headers["stripe-signature"]), "whsec_local_only");
        await onEvent(event);
        res.end("ok");
      } catch (err) {
        res.statusCode = 400;
        res.end(String(err));
      }
    });
  });
  await new Promise<void>((r) => server.listen(3999, "0.0.0.0", r));
  await sim.post("/_sim/config", { webhookUrl: "http://host.docker.internal:3999/hook" });
  return { close: () => new Promise((r) => server.close(r)) };
}

export const waitFor = async <T>(fn: () => Promise<T | undefined | null | false>, ms = 8000): Promise<T> => {
  const start = Date.now();
  // Polls a condition with a deadline: event delivery from the simulator is asynchronous.
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() - start > ms) throw new Error("timed out waiting for condition");
    await new Promise((r) => setTimeout(r, 100));
  }
};
