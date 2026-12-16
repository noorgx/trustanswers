// Points the Stripe simulator's webhooks at the e2e server (the database is made by prepare.mts).
export default async function globalSetup() {
  const sim = process.env.STRIPE_API_BASE ?? "http://127.0.0.1:12112";
  await fetch(`${sim}/_sim/reset`, { method: "POST" });
  await fetch(`${sim}/_sim/config`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ webhookUrl: process.env.E2E_WEBHOOK_URL ?? "http://host.docker.internal:3100/api/stripe/webhook" }),
  });
}
