# 0005. Runtime: Next.js on ECS, pg-boss jobs, no component cache

Date: 2026-12-16. Status: accepted.

## Decision
- Next.js 16 App Router, standalone output, on ECS Fargate behind an ALB, next to a worker service and RDS Postgres 17. AWS keeps it beside the database and the embedding sidecar. Vercel would need a second place for the worker and the queue.
- Jobs on pg-boss 12, in the same Postgres: ingest, answer, seat sync, overage report (cron each minute), and a dead-letter queue that marks the item failed. No broker to run.
  - Retries: 3 or 5 per queue, with backoff.
  - Duplicate jobs are harmless: handlers skip work that is already done.
- `cacheComponents` off: every app page reads the session per request.

## Consequences
- One model runner on one GPU drafts 45 answers a minute at concurrency 4. Concurrency 8 gives the same throughput at twice the latency, so scaling means model replicas or the Claude API, not more workers.
