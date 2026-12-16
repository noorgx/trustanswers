import { and, count, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { documents, questionnaires, questions, sentEmails, subscriptions, usageLedger } from "@/db/schema";
import { answerQuestion, approveAnswer, createQuestionnaire, exportCsv } from "@/server/answers/service";
import { recordAnswerUsage } from "@/server/billing/service";
import { AppError } from "@/server/errors";
import { boss } from "@/server/jobs/queue";
import { retrieve } from "@/server/kb/retrieve";
import { addDocument, ingestDocument } from "@/server/kb/service";
import { ensureTestDatabase, makeOrg, truncateAll, useMockModels } from "./helpers";

const POLICY = `# Encryption Policy
## At rest
Customer data at rest is encrypted with AES-256 using AWS KMS customer managed keys rotated yearly.
## In transit
All external traffic uses TLS 1.2 or higher. HSTS is enabled on every public endpoint.
# Access Control
## Multi-factor authentication
Multi-factor authentication is required for every workforce account, including contractors.`;

async function seededOrg() {
  const ctx = await makeOrg();
  const docId = await addDocument(ctx, { title: "Security Policies", filename: "policies.md", content: POLICY });
  await ingestDocument(docId);
  return ctx;
}

beforeAll(async () => {
  await ensureTestDatabase();
});
afterAll(async () => {
  await (await boss()).stop({ graceful: false });
});
beforeEach(async () => {
  await truncateAll();
  useMockModels();
});

describe("knowledge base", () => {
  it("ingests a document into passages and retrieves the matching one inside the org only", async () => {
    const ctx = await seededOrg();
    const [doc] = await db.select().from(documents).where(eq(documents.orgId, ctx.orgId));
    expect(doc).toMatchObject({ status: "ready", chunkCount: 3 });

    const hits = await retrieve(ctx.orgId, "Is customer data encrypted at rest with AES-256?");
    expect(hits[0].heading).toBe("Encryption Policy > At rest");

    const other = await makeOrg("Other Co");
    expect(await retrieve(other.orgId, "encrypted at rest AES-256")).toEqual([]);
  });

  it("re-ingesting the same document leaves the same passages (safe retry)", async () => {
    const ctx = await seededOrg();
    const [doc] = await db.select().from(documents).where(eq(documents.orgId, ctx.orgId));
    await ingestDocument(doc.id);
    const [again] = await db.select().from(documents).where(eq(documents.id, doc.id));
    expect(again.chunkCount).toBe(3);
  });
});

describe("answers", () => {
  it("drafts a cited answer, counts usage once, and a repeat run is skipped", async () => {
    const ctx = await seededOrg();
    const qid = await createQuestionnaire(ctx, { title: "Vendor review", customer: "Acme Bank", raw: "Is customer data encrypted at rest?" });
    const [q] = await db.select().from(questions).where(eq(questions.questionnaireId, qid));

    expect(await answerQuestion(q.id)).toBe("drafted");
    expect(await answerQuestion(q.id)).toBe("skipped");

    const [after] = await db.select().from(questions).where(eq(questions.id, q.id));
    expect(after.status).toBe("drafted");
    expect(after.citations[0].documentTitle).toBe("Security Policies");
    expect(after.source).toBe("model");
    const [{ n }] = await db.select({ n: count() }).from(usageLedger).where(eq(usageLedger.orgId, ctx.orgId));
    expect(n).toBe(1);
  });

  it("sends an answer with an invented quote to review", async () => {
    useMockModels(() => ({ status: "answered", answer: "Yes, AES-512.", confidence: 0.95, citations: [{ source: 1, quote: "encrypted with AES-512" }] }));
    const ctx = await seededOrg();
    const qid = await createQuestionnaire(ctx, { title: "R", customer: "C", raw: "Is data encrypted at rest?" });
    const [q] = await db.select().from(questions).where(eq(questions.questionnaireId, qid));
    await answerQuestion(q.id);
    const [after] = await db.select().from(questions).where(eq(questions.id, q.id));
    expect(after.status).toBe("needs_review");
    expect(after.confidence).toBeLessThanOrEqual(0.3);
    expect(after.error).toMatch(/quote not found/);
  });

  it("moves the questionnaire to review when the last answer lands, and emails the creator once", async () => {
    const ctx = await seededOrg();
    const qid = await createQuestionnaire(ctx, { title: "Vendor review", customer: "Acme Bank", raw: "Do you use MFA?\nIs TLS used in transit?" });
    for (const q of await db.select().from(questions).where(eq(questions.questionnaireId, qid))) await answerQuestion(q.id);
    const [qn] = await db.select().from(questionnaires).where(eq(questionnaires.id, qid));
    expect(qn.status).toBe("in_review");
    const mails = await db.select().from(sentEmails).where(eq(sentEmails.idempotencyKey, `answers-ready:${qid}`));
    expect(mails).toHaveLength(1);
  });

  it("reuses an approved answer for the same question without a model call or a charge", async () => {
    const ctx = await seededOrg();
    const first = await createQuestionnaire(ctx, { title: "A", customer: "C1", raw: "Do you require MFA?" });
    const [q1] = await db.select().from(questions).where(eq(questions.questionnaireId, first));
    await answerQuestion(q1.id);
    await approveAnswer(ctx, q1.id, { version: 1, answer: "Yes. MFA is required for every workforce account." });

    const draft = useMockModels();
    const second = await createQuestionnaire(ctx, { title: "B", customer: "C2", raw: "do you require mfa" });
    const [q2] = await db.select().from(questions).where(eq(questions.questionnaireId, second));
    expect(await answerQuestion(q2.id)).toBe("library");
    expect(draft.doGenerateCalls).toHaveLength(0);
    const [after] = await db.select().from(questions).where(eq(questions.id, q2.id));
    expect(after).toMatchObject({ source: "library", answer: "Yes. MFA is required for every workforce account." });
    const [{ n }] = await db.select({ n: count() }).from(usageLedger).where(eq(usageLedger.orgId, ctx.orgId));
    expect(n).toBe(1);
  });

  it("rejects a stale approval with 409 instead of overwriting a newer edit", async () => {
    const ctx = await seededOrg();
    const qid = await createQuestionnaire(ctx, { title: "R", customer: "C", raw: "Do you use MFA?" });
    const [q] = await db.select().from(questions).where(eq(questions.questionnaireId, qid));
    await answerQuestion(q.id);
    await approveAnswer(ctx, q.id, { version: 1, answer: "Edited by reviewer A." });
    await expect(approveAnswer(ctx, q.id, { version: 1, answer: "Edited by reviewer B." })).rejects.toMatchObject({ status: 409 });
    const [after] = await db.select().from(questions).where(eq(questions.id, q.id));
    expect(after.answer).toBe("Edited by reviewer A.");
    const [qn] = await db.select().from(questionnaires).where(eq(questionnaires.id, qid));
    expect(qn.status).toBe("approved");
  });

  it("exports approved answers as CSV with sources", async () => {
    const ctx = await seededOrg();
    const qid = await createQuestionnaire(ctx, { title: "Vendor review", customer: "Acme Bank", raw: 'section,question\nAccess,"Do you use MFA, always?"' });
    const [q] = await db.select().from(questions).where(eq(questions.questionnaireId, qid));
    await answerQuestion(q.id);
    await approveAnswer(ctx, q.id, { version: 1 });
    const { filename, body } = await exportCsv(ctx, qid);
    expect(filename).toBe("acme-bank-vendor-review.csv");
    expect(body.split("\n")[1]).toMatch(/^"1","Access","Do you use MFA, always\?","Yes\. .*","Security Policies"$/);
  });
});

describe("quota", () => {
  it("stops a free org at 25 answers and marks the question failed, without calling the model", async () => {
    const ctx = await seededOrg();
    const qid = await createQuestionnaire(ctx, { title: "R", customer: "C", raw: "Do you use MFA?" });
    const [q] = await db.select().from(questions).where(eq(questions.questionnaireId, qid));
    await db.transaction(async (tx) => {
      for (let i = 0; i < 25; i++) await recordAnswerUsage(tx, ctx.orgId, crypto.randomUUID());
    });
    const draft = useMockModels();
    expect(await answerQuestion(q.id)).toBe("quota");
    expect(draft.doGenerateCalls).toHaveLength(0);
    const [after] = await db.select().from(questions).where(eq(questions.id, q.id));
    expect(after).toMatchObject({ status: "failed" });
    expect(after.error).toMatch(/allowance used \(25\)/);
  });

  it("lets exactly one of 10 concurrent answers take the last free slot", async () => {
    const ctx = await makeOrg();
    await db.transaction(async (tx) => {
      for (let i = 0; i < 24; i++) await recordAnswerUsage(tx, ctx.orgId, crypto.randomUUID());
    });
    // Open 10 pool connections first, so the 10 transactions really run at the same time.
    await Promise.all(Array.from({ length: 10 }, () => db.execute(sql`select pg_sleep(0.05)`)));
    const results = await Promise.allSettled(
      Array.from({ length: 10 }, () => db.transaction((tx) => recordAnswerUsage(tx, ctx.orgId, crypto.randomUUID()))),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(rejected.every((r) => r.reason instanceof AppError && r.reason.status === 402)).toBe(true);
    const [{ n }] = await db.select({ n: count() }).from(usageLedger).where(eq(usageLedger.orgId, ctx.orgId));
    expect(n).toBe(25);
  });

  it("marks answers past the allowance as overage on a paid plan instead of blocking", async () => {
    const ctx = await makeOrg();
    await db.update(subscriptions).set({ plan: "team", status: "active", seats: 1, periodStart: new Date(Date.now() - 86_400_000) }).where(eq(subscriptions.orgId, ctx.orgId));
    await db.transaction(async (tx) => {
      for (let i = 0; i < 152; i++) await recordAnswerUsage(tx, ctx.orgId, crypto.randomUUID());
    });
    const [{ n }] = await db.select({ n: count() }).from(usageLedger).where(and(eq(usageLedger.orgId, ctx.orgId), eq(usageLedger.overage, true)));
    expect(n).toBe(2);
  });
});
