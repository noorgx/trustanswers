# TrustAnswers: B2B SaaS that answers security questionnaires from your own policies

Showcase project (not client work). A full SaaS, not a demo page. The sample company (Northwind Ledger) and all data are fictional.

- **Product:** landing page and sign-up, teams with roles, transactional email, product analytics and a platform admin view.
- **Billing:** Stripe per-seat plans plus metered AI usage.
- **AI feature:** drafted answers with checked citations.
- **Stack:** Next.js 16 (App Router), TypeScript, shadcn/ui, Drizzle + PostgreSQL 17 + pgvector, Better Auth (orgs, roles, magic links), Stripe Billing (Checkout, portal, seat quantity, Billing Meters), Vercel AI SDK 7 + Claude / local model, pg-boss, React Email + Resend, PostHog, Playwright, k6, Terraform (AWS ECS).

![Review screen](docs/screenshots/04-review-drafted.png)

## Results

All measured locally: one RTX 5060 Ti, `qwen3.5:4b` for drafting, `qwen3-embedding:0.6b` for embeddings, at $0 per token. Production drafts with Claude Opus 5.5. Its numbers need an API key and a spending yes (todo below).

**Answer quality: 60 questions on the 8 Northwind policies** (52 answerable, 8 not covered; split by id: odd ids train, even ids test)

| Prompt | Pass | Train | Test | Answers when covered | Abstains when not | Fact recall | Verified citations |
|---|---|---|---|---|---|---|---|
| v1 verdict first | 13.3% | 13.3% | 13.3% | 0% | 100% | 75.4% | n/a |
| v2 evidence first | 91.7% | 90.0% | 93.3% | 100% | 50% | 98.4% | 100% |
| **v3** v2 + no "No" from silence | **91.7%** | 90.0% | **93.3%** | 100% | **62.5%** | 98.4% | 98.1% |

- **Field order did the work.** v1 asked for the verdict first, and the model called answerable questions "insufficient" and then wrote the answer anyway. v2 puts quotes first and the verdict last. Under constrained decoding the model reads the evidence before it decides.
- **Repeatable runs.** Temperature 0 and a fixed seed on the local model: two v3 runs gave the same 60 answers, word for word. Before that, the same prompt scored 77% and 87% on two runs.
- **v3 is the default.** Same pass rate as v2, with a trade: one more uncovered question refused correctly (62.5% vs 50%), one answerable question lost (96.2% vs 98.1%). For a security answer, refusing beats inventing. Its BYOK example sits close to case q59, but q59 is in train, so the test score is clean.
- **Still wrong with v3:**
  - "on-premises?" answered "No" from silence
  - ISO 27701 confused with 27001
  - "BYOK?" answered "Yes" because AWS calls its own keys "customer managed keys"
  - in the real run, "Yes." on one question whose correct answer was "No" (the reviewer fixed it in the screenshot below)

**Load and throughput**

| What | Number |
|---|---|
| Stripe webhooks (k6, signed, 10% delivered twice) | 200 events/s for 30 s: p95 **8 ms**, 0 errors; 6,000 events + 604 repeats gave exactly **6,000** inbox rows. At a 1,000/s target one Node process sustains about 910/s with p95 242 ms, still exactly once (18,207 = 18,207) |
| Review screen (20 signed-in users, 30 s) | review page p95 **167 ms**, CSV export p95 79 ms, 6,541 of 6,541 checks passed |
| Answer drafting (retrieve + draft + checks + usage + write) | 25 answers/min at concurrency 1, **45/min at 4**, 44/min at 8: one GPU model runner is the limit, so 4 is the default |
| Single answer | retrieval 70 ms, draft 1.5 s; the 20-question sample drafted in 36 s |
| Quota under contention | 10 concurrent answers at the last free slot: exactly 1 succeeds. Without the advisory lock all 10 do (checked by removing it) |
| Tests | 37 vitest (18 unit, 19 integration on Postgres + the Stripe simulator + SMTP), 2 Playwright end-to-end journeys |

## What testing found

Findings from the eval runs are listed under Results (field order, repeatable runs, the v3 trade, the cases still wrong). Quota under contention was checked by removing the advisory lock: all 10 concurrent answers then succeed.

## How it works

**What it does**

1. Sign up, name the workspace, invite the team. Roles: owner, admin, reviewer, member, viewer.
2. Upload policies (Markdown or text). They are chunked by heading, embedded, and indexed for vector and full-text search.
3. Import a questionnaire (CSV or paste, up to 500 questions). A worker drafts each answer:
   - it quotes the passages it used
   - the server checks every quote word for word against those passages
   - low confidence or a failed check sends the answer to review
4. Reviewers edit and approve, then export CSV. Approved answers are reused for the same question later: no model call, no charge.
5. Billing:
   - Free: 2 seats, 25 answers a month
   - Team $20 and Business $45 per seat, with 150 and 400 answers per seat
   - extra answers cost $0.05 each, through a Stripe meter

**How it stays correct**

| Concern | How |
|---|---|
| Duplicate Stripe events | `stripe_events` inbox row in the same transaction as the effect; subscription events re-fetch the live subscription (arrival order is not guaranteed) |
| Double billing | one `usage_ledger` row per question (unique); quota check and insert under a per-org advisory lock; meter events reuse the ledger id as `identifier`, so a resend counts once |
| Seat changes | a job compares members with the Stripe quantity and updates only on a difference, keyed by job id; a burst of invites collapses into one job |
| Lost updates on review | optimistic version: a stale approval gets 409 instead of overwriting a newer edit |
| Duplicate emails | `sent_emails` row per idempotency key, claimed before sending, released if sending fails |
| Jobs | pg-boss in Postgres: retries with backoff, dead-letter queue marks the document or question failed |
| Tenancy | every customer table has `org_id`; retrieval filters by org in the same SQL (tested: another org gets nothing) |
| Authorization | `proxy.ts` only redirects; every action and route checks the session and role (`src/server/context.ts`) |
| Observability | worker Prometheus metrics on :9464 (jobs by outcome, duration); CloudWatch logs and a 5xx alarm in Terraform |

## Screenshots

A real run: sample policies, the 20-question sample questionnaire, `qwen3.5:4b`, prompt v3.

<!-- gallery:screenshots:start -->
14 screenshots from local runs (showcase, not client data).

<table>
<tr><td width="50%" valign="top"><a href="docs/screenshots/01-landing.png"><img src="docs/screenshots/01-landing.png" alt="Landing, pricing from the same plan limits the app enforces"></a><br><sub>Landing, pricing from the same plan limits the app enforces</sub></td><td width="50%" valign="top"><a href="docs/screenshots/02-onboarding.png"><img src="docs/screenshots/02-onboarding.png" alt="Onboarding: workspace, policies, first questionnaire"></a><br><sub>Onboarding: workspace, policies, first questionnaire</sub></td></tr>
<tr><td width="50%" valign="top"><a href="docs/screenshots/02b-sign-up.png"><img src="docs/screenshots/02b-sign-up.png" alt="Sign up"></a><br><sub>Sign up</sub></td><td width="50%" valign="top"><a href="docs/screenshots/03-overview.png"><img src="docs/screenshots/03-overview.png" alt="Overview"></a><br><sub>Overview</sub></td></tr>
<tr><td width="50%" valign="top"><a href="docs/screenshots/04-review-drafted.png"><img src="docs/screenshots/04-review-drafted.png" alt="Drafted answers with verified quotes, lowest confidence first"></a><br><sub>Drafted answers with verified quotes, lowest confidence first</sub></td><td width="50%" valign="top"><a href="docs/screenshots/05-edit-answer.png"><img src="docs/screenshots/05-edit-answer.png" alt="Reviewer fixes a wrong "Yes." before approving"></a><br><sub>Reviewer fixes a wrong "Yes." before approving</sub></td></tr>
<tr><td width="50%" valign="top"><a href="docs/screenshots/06-review-not-covered.png"><img src="docs/screenshots/06-review-not-covered.png" alt="FedRAMP: not in the policies, so no answer is invented"></a><br><sub>FedRAMP: not in the policies, so no answer is invented</sub></td><td width="50%" valign="top"><a href="docs/screenshots/07-questionnaires.png"><img src="docs/screenshots/07-questionnaires.png" alt="Questionnaires and progress"></a><br><sub>Questionnaires and progress</sub></td></tr>
<tr><td width="50%" valign="top"><a href="docs/screenshots/08-knowledge-base.png"><img src="docs/screenshots/08-knowledge-base.png" alt="Knowledge base: 8 documents, 51 passages"></a><br><sub>Knowledge base: 8 documents, 51 passages</sub></td><td width="50%" valign="top"><a href="docs/screenshots/09-team-roles.png"><img src="docs/screenshots/09-team-roles.png" alt="Team, roles, invitations"></a><br><sub>Team, roles, invitations</sub></td></tr>
<tr><td width="50%" valign="top"><a href="docs/screenshots/10-billing.png"><img src="docs/screenshots/10-billing.png" alt="Team plan after Checkout: 2 seats, 300 answers, invoice"></a><br><sub>Team plan after Checkout: 2 seats, 300 answers, invoice</sub></td><td width="50%" valign="top"><a href="docs/screenshots/11-stripe-portal-sim.png"><img src="docs/screenshots/11-stripe-portal-sim.png" alt="Billing portal (local Stripe simulator)"></a><br><sub>Billing portal (local Stripe simulator)</sub></td></tr>
<tr><td width="50%" valign="top"><a href="docs/screenshots/12-admin.png"><img src="docs/screenshots/12-admin.png" alt="Platform admin: MRR, activation funnel, orgs"></a><br><sub>Platform admin: MRR, activation funnel, orgs</sub></td><td width="50%" valign="top"><a href="docs/screenshots/13-email-answers-ready.png"><img src="docs/screenshots/13-email-answers-ready.png" alt=""Answers ready" email (React Email, Mailpit)"></a><br><sub>"Answers ready" email (React Email, Mailpit)</sub></td></tr>
</table>
<!-- gallery:screenshots:end -->

## Architecture

<!-- gallery:architecture:start -->
Nine draw.io diagrams; source in `docs/diagrams/architecture.drawio`. Click for full size.

<table>
<tr><td width="33%" valign="top"><a href="docs/diagrams/1-context.png"><img src="docs/diagrams/1-context.png" alt="1. System context"></a><br><sub>1. System context</sub></td><td width="33%" valign="top"><a href="docs/diagrams/2-containers.png"><img src="docs/diagrams/2-containers.png" alt="2. Containers"></a><br><sub>2. Containers</sub></td><td width="33%" valign="top"><a href="docs/diagrams/3-deployment.png"><img src="docs/diagrams/3-deployment.png" alt="3. Deployment (AWS)"></a><br><sub>3. Deployment (AWS)</sub></td></tr>
<tr><td width="33%" valign="top"><a href="docs/diagrams/4-data-flow.png"><img src="docs/diagrams/4-data-flow.png" alt="4. Data flow"></a><br><sub>4. Data flow</sub></td><td width="33%" valign="top"><a href="docs/diagrams/5-sequence.png"><img src="docs/diagrams/5-sequence.png" alt="5. Sequence: upgrade and answer"></a><br><sub>5. Sequence: upgrade and answer</sub></td><td width="33%" valign="top"><a href="docs/diagrams/6-use-cases.png"><img src="docs/diagrams/6-use-cases.png" alt="6. Use cases"></a><br><sub>6. Use cases</sub></td></tr>
<tr><td width="33%" valign="top"><a href="docs/diagrams/7-modules.png"><img src="docs/diagrams/7-modules.png" alt="7. Modules"></a><br><sub>7. Modules</sub></td><td width="33%" valign="top"><a href="docs/diagrams/8-data-model.png"><img src="docs/diagrams/8-data-model.png" alt="8. ERD"></a><br><sub>8. ERD</sub></td><td width="33%" valign="top"><a href="docs/diagrams/9-state-machines.png"><img src="docs/diagrams/9-state-machines.png" alt="9. State machines"></a><br><sub>9. State machines</sub></td></tr>
</table>
<!-- gallery:architecture:end -->

All 9 diagrams are pages of [docs/diagrams/architecture.drawio](docs/diagrams/architecture.drawio). They come from `scripts/generate_diagrams.py`.

## Run it

Needs Node 24, Docker. A GPU makes drafting fast; `AI_PROVIDER=fake` runs everything without one.

```bash
npm install
cp .env.example .env
docker compose --profile llm up -d          # Postgres + pgvector :54460, Mailpit :8026, Stripe simulator :12112, Ollama :11436
docker compose exec ollama ollama pull qwen3.5:4b && docker compose exec ollama ollama pull qwen3-embedding:0.6b
npm run db:migrate
npm run dev                                  # app on :3000 (on Windows, start it from PowerShell)
npm run worker                               # jobs and metrics on :9464
```

Sign up at http://localhost:3000. Onboarding offers the sample policies and the sample questionnaire.

```bash
npx vitest run                               # 37 unit + integration tests
npm run e2e                                  # Playwright journey (fake models, own database)
npx tsx --env-file=.env evals/run-eval.mts --prompt v3       # 60-case eval on the local model
npx tsx --env-file=.env scripts/bench-answers.mts 24 1,4,8   # drafting throughput
docker run --rm -v "$PWD/loadtest:/s" grafana/k6 run /s/webhooks.js
```

Whole stack in containers: `docker compose --profile app --profile llm up -d --build` (web, worker, one-off migrate).

**Stripe locally.** `sim/server.mjs` stands in for Stripe Billing: customers, Checkout in subscription mode, seat quantity changes, the portal, meter events with identifier dedupe, signed webhooks, and period renewals that invoice seats plus metered usage. Response shapes come from Stripe's official OpenAPI spec (`scripts/extract-stripe-contract.mjs`, `contracts/stripe/subset.json`). It is a test stand-in, not a mock of all of Stripe.

## Cloud version

`deploy/terraform` (`terraform validate` passes):

- VPC over 2 AZs
- ALB with TLS 1.3
- ECS Fargate:
  - web x2
  - worker 1 to 6, scaling on CPU
  - a one-off migrate task
  - an embedding sidecar in web and worker
- RDS Postgres 17 Multi-AZ, encrypted, 14-day backups
- ECR with scan on push
- Secrets Manager
- CloudWatch

CI (`.github/workflows/ci.yml`):

- lint, types, vitest and the Playwright journey
- eval rescoring from the committed results
- both images with Trivy
- Terraform validate

**Cost (estimates, not billed)**

| Item | Number |
|---|---|
| Claude Opus 5.5 per 100 questions | about **$0.54** (50,857 tokens per 60 questions, at $4 in / $20 out) |
| Model cost per Team seat (150 answers) | about $0.81, 4% of the $20 seat price |
| AWS (2 web + 1 worker on Fargate 1 vCPU / 3 GB, RDS t4g.medium Multi-AZ, ALB, NAT) | about **$280 a month** before traffic |

## Decisions

<!-- gallery:decisions:start -->
- [0001. Better Auth for accounts, organizations and roles](docs/adr/0001-auth-better-auth.md)
- [0002. Billing: per-seat plans plus a Stripe meter for AI answers](docs/adr/0002-billing-seats-plus-meter.md)
- [0003. Retrieval: pgvector and Postgres full text in one query](docs/adr/0003-retrieval-pgvector-hybrid.md)
- [0004. Drafting: evidence first, quotes checked against the passages](docs/adr/0004-grounded-drafting.md)
- [0005. Runtime: Next.js on ECS, pg-boss jobs, no component cache](docs/adr/0005-runtime-and-jobs.md)
<!-- gallery:decisions:end -->

## Limits

- Policy upload takes Markdown and text. PDF and DOCX parsing is not built.
- One model runner per GPU caps drafting at about 45 answers a minute. Production scales through the Claude API rate limit instead.
- The worker image is 1.04 GB because it installs all production dependencies; a slimmer bundle is possible.

## Todo (needs the owner)

- GitHub Actions billing: CI is committed but has not run.
- Claude API key and a spending yes, to run the eval on `claude-opus-5-5` (about $0.32 per 60-question run).
- Stripe account (test mode): products with lookup keys `team_seat`, `business_seat`, `ai_answer_overage`, a meter `ai_answer`, and a webhook endpoint.
- Resend domain and key, PostHog project key.
- AWS account and domain for the deploy.
