import { createHash } from "node:crypto";
import { and, asc, count, desc, eq, ne, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { auditLog, questionnaires, questions, user } from "@/db/schema";
import { sendEmail } from "@/lib/email/send";
import { track } from "../analytics";
import { allowance, recordAnswerUsage } from "../billing/service";
import type { OrgContext } from "../context";
import { env } from "../env";
import { AppError, conflict, invalid, notFound } from "../errors";
import { enqueueAnswers } from "../jobs/queue";
import { retrieve } from "../kb/retrieve";
import { draftAnswer } from "./draft";

export const MAX_QUESTIONS = 500;

export const normalize = (q: string) => q.toLowerCase().replace(/\s+/g, " ").replace(/[?.!\s]+$/, "").trim();
export const normHash = (q: string) => createHash("sha256").update(normalize(q)).digest("hex");

// Accepts CSV with a "question" column (and optional "section"), or one question per line.
export function parseQuestions(raw: string): { section: string | null; text: string }[] {
  const lines = raw.replace(/\r\n/g, "\n").split("\n").filter((l) => l.trim());
  if (lines.length === 0) return [];
  const header = splitCsv(lines[0]).map((h) => h.trim().toLowerCase());
  const qi = header.indexOf("question");
  if (qi >= 0) {
    const si = header.indexOf("section");
    return lines
      .slice(1)
      .map(splitCsv)
      .map((cols) => ({ section: si >= 0 ? cols[si]?.trim() || null : null, text: (cols[qi] ?? "").trim() }))
      .filter((q) => q.text);
  }
  return lines.map((l) => ({ section: null, text: l.trim() }));
}

function splitCsv(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

export async function createQuestionnaire(ctx: OrgContext, input: { title: string; customer: string; raw: string; dueDate?: Date | null }) {
  const parsed = parseQuestions(input.raw);
  if (parsed.length === 0) throw invalid("No questions found. Paste one per line or upload a CSV with a 'question' column.");
  if (parsed.length > MAX_QUESTIONS) throw invalid(`A questionnaire holds up to ${MAX_QUESTIONS} questions.`);
  if (!input.title.trim() || !input.customer.trim()) throw invalid("Title and customer are required.");
  const { id, questionIds } = await db.transaction(async (tx) => {
    const [q] = await tx
      .insert(questionnaires)
      .values({ orgId: ctx.orgId, title: input.title.trim(), customer: input.customer.trim(), status: "answering", dueDate: input.dueDate ?? null, createdBy: ctx.userId })
      .returning({ id: questionnaires.id });
    const rows = await tx
      .insert(questions)
      .values(parsed.map((p, i) => ({ questionnaireId: q.id, orgId: ctx.orgId, ord: i + 1, section: p.section, text: p.text, normHash: normHash(p.text) })))
      .returning({ id: questions.id });
    await tx.insert(auditLog).values({ orgId: ctx.orgId, actorId: ctx.userId, action: "questionnaire.created", entity: "questionnaire", entityId: q.id, detail: { questions: rows.length } });
    return { id: q.id, questionIds: rows.map((r) => r.id) };
  });
  await enqueueAnswers(questionIds);
  await track("questionnaire_created", { orgId: ctx.orgId, userId: ctx.userId }, { questions: questionIds.length });
  return id;
}

export async function listQuestionnaires(orgId: string) {
  return db
    .select({
      id: questionnaires.id,
      title: questionnaires.title,
      customer: questionnaires.customer,
      status: questionnaires.status,
      dueDate: questionnaires.dueDate,
      createdAt: questionnaires.createdAt,
      total: sql<number>`count(${questions.id})::int`,
      approved: sql<number>`count(${questions.id}) filter (where ${questions.status} = 'approved')::int`,
      review: sql<number>`count(${questions.id}) filter (where ${questions.status} = 'needs_review')::int`,
    })
    .from(questionnaires)
    .leftJoin(questions, eq(questions.questionnaireId, questionnaires.id))
    .where(eq(questionnaires.orgId, orgId))
    .groupBy(questionnaires.id)
    .orderBy(desc(questionnaires.createdAt));
}

export async function getQuestionnaire(orgId: string, id: string) {
  const [q] = await db.select().from(questionnaires).where(and(eq(questionnaires.id, id), eq(questionnaires.orgId, orgId)));
  if (!q) throw notFound("Questionnaire");
  const items = await db.select().from(questions).where(eq(questions.questionnaireId, id)).orderBy(asc(questions.ord));
  return { ...q, questions: items };
}

// Job: draft one answer. Reuses an approved answer to the same question when the library has
// one (no model call, no charge). Otherwise retrieves, drafts, checks, and records usage and the
// answer in one transaction, so a retry never charges twice or leaves a charged blank answer.
export async function answerQuestion(questionId: string): Promise<"drafted" | "library" | "skipped" | "quota"> {
  const [q] = await db.select().from(questions).where(eq(questions.id, questionId));
  if (!q || q.status !== "pending") return "skipped";

  const [prior] = await db
    .select({ answer: questions.answer, citations: questions.citations })
    .from(questions)
    .where(and(eq(questions.orgId, q.orgId), eq(questions.normHash, q.normHash), eq(questions.status, "approved"), ne(questions.id, q.id)))
    .orderBy(desc(questions.approvedAt))
    .limit(1);
  if (prior?.answer) {
    await db
      .update(questions)
      .set({ status: "drafted", answer: prior.answer, citations: prior.citations, confidence: 1, source: "library", error: null, updatedAt: new Date() })
      .where(and(eq(questions.id, q.id), eq(questions.status, "pending")));
    await afterAnswer(q.questionnaireId);
    return "library";
  }

  // Cheap check before spending model tokens; the transaction below re-checks under a lock.
  const a = await allowance(q.orgId);
  if (a.used >= a.included && !a.overageAllowed) {
    await failQuestion(q.id, `Monthly AI answer allowance used (${a.included}). Upgrade to continue.`);
    await afterAnswer(q.questionnaireId);
    return "quota";
  }

  const passages = await retrieve(q.orgId, q.text);
  const draft = await draftAnswer(q.text, passages);
  try {
    await db.transaction(async (tx) => {
      await recordAnswerUsage(tx, q.orgId, q.id);
      await tx
        .update(questions)
        .set({
          status: draft.needsReview ? "needs_review" : "drafted",
          answer: draft.answer,
          confidence: draft.confidence,
          citations: draft.citations,
          source: "model",
          error: draft.problems.length ? draft.problems.join("; ") : null,
          updatedAt: new Date(),
        })
        .where(and(eq(questions.id, q.id), eq(questions.status, "pending")));
    });
  } catch (err) {
    if (err instanceof AppError && err.code === "quota_exceeded") {
      await failQuestion(q.id, err.message);
      await afterAnswer(q.questionnaireId);
      return "quota";
    }
    throw err;
  }
  await track("answer_drafted", { orgId: q.orgId }, { model: draft.model, confidence: draft.confidence, review: draft.needsReview, tokens: draft.inputTokens + draft.outputTokens });
  await afterAnswer(q.questionnaireId);
  return "drafted";
}

export async function failQuestion(questionId: string, error: string) {
  await db.update(questions).set({ status: "failed", error, updatedAt: new Date() }).where(eq(questions.id, questionId));
}

// When the last pending question is done, move the questionnaire to review and email its creator once.
async function afterAnswer(questionnaireId: string) {
  const [{ pending }] = await db
    .select({ pending: count() })
    .from(questions)
    .where(and(eq(questions.questionnaireId, questionnaireId), eq(questions.status, "pending")));
  if (pending > 0) return;
  const moved = await db
    .update(questionnaires)
    .set({ status: "in_review" })
    .where(and(eq(questionnaires.id, questionnaireId), eq(questionnaires.status, "answering")))
    .returning();
  if (moved.length === 0) return;
  const qn = moved[0];
  const stats = await db
    .select({ status: questions.status, n: count() })
    .from(questions)
    .where(eq(questions.questionnaireId, questionnaireId))
    .groupBy(questions.status);
  const n = (s: string) => stats.find((x) => x.status === s)?.n ?? 0;
  if (!qn.createdBy) return;
  const [creator] = await db.select({ email: user.email }).from(user).where(eq(user.id, qn.createdBy));
  if (!creator) return;
  await sendEmail({
    to: creator.email,
    template: "answers-ready",
    data: { url: `${env.APP_URL}/app/questionnaires/${qn.id}`, title: qn.title, drafted: String(n("drafted") + n("needs_review")), review: String(n("needs_review") + n("failed")) },
    idempotencyKey: `answers-ready:${qn.id}`,
  });
}

// Optimistic lock: the reviewer approves the version they read. If someone else changed the
// answer since, the update matches no row and the reviewer gets a 409 instead of overwriting.
export async function approveAnswer(ctx: OrgContext, questionId: string, input: { version: number; answer?: string }) {
  const answer = input.answer?.trim();
  if (answer !== undefined && !answer) throw invalid("The answer cannot be empty.");
  const updated = await db
    .update(questions)
    .set({
      status: "approved",
      ...(answer ? { answer } : {}),
      approvedBy: ctx.userId,
      approvedAt: new Date(),
      version: sql`${questions.version} + 1`,
      updatedAt: new Date(),
    })
    .where(and(eq(questions.id, questionId), eq(questions.orgId, ctx.orgId), eq(questions.version, input.version)))
    .returning({ questionnaireId: questions.questionnaireId, version: questions.version });
  if (updated.length === 0) {
    const [exists] = await db.select({ v: questions.version }).from(questions).where(and(eq(questions.id, questionId), eq(questions.orgId, ctx.orgId)));
    if (!exists) throw notFound("Question");
    throw conflict("Someone changed this answer after you opened it. Reload to see the latest version.");
  }
  await db.insert(auditLog).values({ orgId: ctx.orgId, actorId: ctx.userId, action: answer ? "answer.edited_approved" : "answer.approved", entity: "question", entityId: questionId });
  const qid = updated[0].questionnaireId;
  const [{ open }] = await db
    .select({ open: count() })
    .from(questions)
    .where(and(eq(questions.questionnaireId, qid), ne(questions.status, "approved")));
  if (open === 0) await db.update(questionnaires).set({ status: "approved" }).where(eq(questionnaires.id, qid));
  await track("answer_approved", { orgId: ctx.orgId, userId: ctx.userId }, { edited: Boolean(answer) });
  return updated[0].version;
}

export async function regenerate(ctx: OrgContext, questionId: string) {
  const res = await db
    .update(questions)
    .set({ status: "pending", error: null, version: sql`${questions.version} + 1`, updatedAt: new Date() })
    .where(and(eq(questions.id, questionId), eq(questions.orgId, ctx.orgId), ne(questions.status, "pending")))
    .returning({ questionnaireId: questions.questionnaireId });
  if (res.length === 0) throw conflict("This question is already being answered.");
  await db.update(questionnaires).set({ status: "answering" }).where(eq(questionnaires.id, res[0].questionnaireId));
  await enqueueAnswers([questionId]);
}

const csvCell = (v: string | null) => `"${(v ?? "").replace(/"/g, '""')}"`;

export async function exportCsv(ctx: OrgContext, questionnaireId: string): Promise<{ filename: string; body: string }> {
  const q = await getQuestionnaire(ctx.orgId, questionnaireId);
  const rows = q.questions.map((x) =>
    [String(x.ord), x.section, x.text, x.status === "approved" ? x.answer : "", x.citations.map((c) => c.documentTitle).filter((v, i, a) => a.indexOf(v) === i).join("; ")]
      .map(csvCell)
      .join(","),
  );
  await track("questionnaire_exported", { orgId: ctx.orgId, userId: ctx.userId }, { questions: q.questions.length });
  const filename = `${q.customer.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-${q.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.csv`;
  return { filename, body: ["#,Section,Question,Answer,Sources", ...rows].join("\n") + "\n" };
}
