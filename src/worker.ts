// Worker process: ingests documents, drafts answers, syncs seats to Stripe, reports metered
// overage each minute, and handles dead letters. Prometheus metrics on :9464/metrics.
import http from "node:http";
import client from "prom-client";
import { answerQuestion, failQuestion } from "./server/answers/service";
import { reportOverage, syncSeats } from "./server/billing/service";
import { ingestDocument, markDocumentFailed } from "./server/kb/service";
import { type AnswerJob, boss, type DeadJob, type IngestJob, Q, type SeatsJob } from "./server/jobs/queue";

const registry = new client.Registry();
client.collectDefaultMetrics({ register: registry });
const jobs = new client.Counter({ name: "jobs_total", help: "Jobs by queue and outcome", labelNames: ["queue", "outcome"], registers: [registry] });
const seconds = new client.Histogram({
  name: "job_seconds",
  help: "Job duration",
  labelNames: ["queue"],
  buckets: [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 30, 60],
  registers: [registry],
});

async function timed<T>(queue: string, run: () => Promise<T>, outcome: (r: T) => string): Promise<T> {
  const end = seconds.startTimer({ queue });
  try {
    const r = await run();
    jobs.inc({ queue, outcome: outcome(r) });
    return r;
  } catch (err) {
    jobs.inc({ queue, outcome: "error" });
    console.error(`[${queue}] job failed:`, err instanceof Error ? err.message : err);
    throw err;
  } finally {
    end();
  }
}

async function main() {
  const b = await boss();
  const concurrency = Number(process.env.ANSWER_CONCURRENCY ?? 4);

  await b.work<IngestJob>(Q.ingest, { localConcurrency: 2 }, async ([job]) =>
    timed(Q.ingest, () => ingestDocument(job.data.documentId), () => "ok"),
  );
  await b.work<AnswerJob>(Q.answer, { localConcurrency: concurrency }, async ([job]) =>
    timed(Q.answer, () => answerQuestion(job.data.questionId), (r) => r),
  );
  await b.work<SeatsJob>(Q.seats, async ([job]) =>
    timed(Q.seats, () => syncSeats(job.data.orgId, job.id), (r) => (r ? "updated" : "unchanged")),
  );
  await b.work(Q.usage, async () => timed(Q.usage, () => reportOverage(), (n) => (n ? "reported" : "none")));
  await b.schedule(Q.usage, "* * * * *");

  // A job that failed every retry lands here with its original payload.
  await b.work<DeadJob & IngestJob & AnswerJob>(Q.dead, async ([job]) => {
    jobs.inc({ queue: Q.dead, outcome: "received" });
    if (job.data.documentId) await markDocumentFailed(job.data.documentId, "Processing failed after 4 attempts. Try uploading again.");
    if (job.data.questionId) await failQuestion(job.data.questionId, "Drafting failed after 4 attempts. Regenerate to try again.");
  });

  const port = Number(process.env.METRICS_PORT ?? 9464);
  http
    .createServer(async (req, res) => {
      if (req.url === "/metrics") {
        res.setHeader("content-type", registry.contentType);
        res.end(await registry.metrics());
      } else res.end("ok");
    })
    .listen(port);
  console.log(`worker running (answer concurrency ${concurrency}), metrics on :${port}`);

  const stop = async () => {
    await b.stop({ graceful: true, timeout: 30_000 });
    process.exit(0);
  };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
