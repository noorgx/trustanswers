// Background jobs on pg-boss (Postgres, no extra broker). Each queue retries with backoff and
// sends jobs that fail every attempt to its dead-letter queue, where a handler marks the
// document or question failed so the UI shows it instead of spinning forever.
import { PgBoss } from "pg-boss";
import { env } from "../env";

export const Q = {
  ingest: "ingest-document",
  answer: "answer-question",
  seats: "sync-seats",
  usage: "report-usage",
  dead: "dead-letter",
} as const;

export interface IngestJob {
  documentId: string;
}
export interface AnswerJob {
  questionId: string;
}
export interface SeatsJob {
  orgId: string;
}
export interface DeadJob {
  queue: string;
  documentId?: string;
  questionId?: string;
}

const g = globalThis as unknown as { boss?: Promise<PgBoss> };

async function start(): Promise<PgBoss> {
  const boss = new PgBoss({ connectionString: env.DATABASE_URL, schema: "pgboss" });
  boss.on("error", (e) => console.error("pg-boss", e));
  await boss.start();
  await boss.createQueue(Q.dead);
  await boss.createQueue(Q.ingest, { retryLimit: 3, retryDelay: 5, retryBackoff: true, expireInSeconds: 600, deadLetter: Q.dead });
  await boss.createQueue(Q.answer, { retryLimit: 3, retryDelay: 5, retryBackoff: true, expireInSeconds: 300, deadLetter: Q.dead });
  await boss.createQueue(Q.seats, { retryLimit: 5, retryDelay: 10, retryBackoff: true, deadLetter: Q.dead });
  await boss.createQueue(Q.usage, { retryLimit: 5, retryDelay: 30, retryBackoff: true });
  return boss;
}

export function boss(): Promise<PgBoss> {
  g.boss ??= start();
  return g.boss;
}

export async function enqueueIngest(documentId: string) {
  return (await boss()).send(Q.ingest, { documentId } satisfies IngestJob, { singletonKey: documentId });
}

// singletonKey: a question already queued is not queued twice (double click, retry of the request).
export async function enqueueAnswers(questionIds: string[]) {
  const b = await boss();
  await b.insert(
    Q.answer,
    questionIds.map((questionId) => ({ data: { questionId } satisfies AnswerJob, singletonKey: questionId })),
  );
}

// One pending seat sync per org; a burst of invites collapses into one Stripe update.
export async function enqueueSeatSync(orgId: string) {
  return (await boss()).send(Q.seats, { orgId } satisfies SeatsJob, { singletonKey: orgId, singletonSeconds: 5 });
}
