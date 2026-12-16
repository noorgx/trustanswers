import { count, eq } from "drizzle-orm";
import type Stripe from "stripe";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { stripeEvents, subscriptions, usageLedger } from "@/db/schema";
import { handleStripeEvent, recordAnswerUsage, reportOverage, startCheckout, syncSeats, type WebhookResult } from "@/server/billing/service";
import { boss } from "@/server/jobs/queue";
import { addMember, ensureTestDatabase, makeOrg, sim, truncateAll, waitFor, webhookReceiver } from "./helpers";

const results: { type: string; result: WebhookResult }[] = [];
let receiver: { close: () => Promise<unknown> };

beforeAll(async () => {
  await ensureTestDatabase();
});
afterAll(async () => {
  await receiver?.close();
  await sim.reset();
  await (await boss()).stop({ graceful: false });
});
beforeEach(async () => {
  await truncateAll();
  await sim.reset();
  results.length = 0;
  await receiver?.close();
  receiver = await webhookReceiver(async (e: Stripe.Event) => {
    results.push({ type: e.type, result: await handleStripeEvent(e) });
  });
});

async function subscribe(members = 3) {
  const ctx = await makeOrg("Northwind Ledger", members);
  const url = await startCheckout(ctx.orgId, "team");
  const res = await sim.pay(url);
  expect(res.status).toBe(303);
  const sub = await waitFor(async () => {
    const [row] = await db.select().from(subscriptions).where(eq(subscriptions.orgId, ctx.orgId));
    return row?.status === "active" ? row : null;
  });
  return { ctx, sub };
}

describe("checkout and webhooks", () => {
  it("activates the team plan with one seat per member after Checkout", async () => {
    const { sub } = await subscribe(3);
    expect(sub).toMatchObject({ plan: "team", status: "active", seats: 3, cancelAtPeriodEnd: false });
    expect(sub.stripeSubscriptionId).toMatch(/^sub_/);
    expect(sub.periodEnd!.getTime() - sub.periodStart!.getTime()).toBe(30 * 86_400_000);
  });

  it("applies an event once when Stripe delivers it again", async () => {
    await subscribe(1);
    const before = await db.select({ n: count() }).from(stripeEvents);
    await sim.post("/_sim/redeliver");
    await waitFor(async () => results.some((r) => r.result === "duplicate"));
    const after = await db.select({ n: count() }).from(stripeEvents);
    expect(after[0].n).toBe(before[0].n);
  });

  it("rejects a second checkout while a subscription is active", async () => {
    const { ctx } = await subscribe(1);
    await expect(startCheckout(ctx.orgId, "business")).rejects.toMatchObject({ status: 409 });
  });

  it("drops to free when the subscription is canceled at period end", async () => {
    const { ctx } = await subscribe(1);
    const portal = await (await fetch(`http://127.0.0.1:12112/v1/billing_portal/sessions`, {
      method: "POST",
      headers: { authorization: "Bearer sk_test_local_only", "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ customer: (await db.select().from(subscriptions).where(eq(subscriptions.orgId, ctx.orgId)))[0].stripeCustomerId!, return_url: "http://localhost:3000/app/billing" }),
    })).json();
    await fetch(`http://127.0.0.1:12112/portal/${portal.id}/cancel`, { method: "POST", redirect: "manual" });
    await waitFor(async () => (await db.select().from(subscriptions).where(eq(subscriptions.orgId, ctx.orgId)))[0].cancelAtPeriodEnd);
    await sim.post("/_sim/advance-period");
    const ended = await waitFor(async () => {
      const [row] = await db.select().from(subscriptions).where(eq(subscriptions.orgId, ctx.orgId));
      return row.status === "canceled" ? row : null;
    });
    expect(ended).toMatchObject({ plan: "free", stripeSubscriptionId: null });
  });

  it("marks the org past due when a renewal payment fails", async () => {
    const { ctx } = await subscribe(1);
    await sim.post("/_sim/faults", { failNextPayment: true });
    await sim.post("/_sim/advance-period");
    await waitFor(async () => (await db.select().from(subscriptions).where(eq(subscriptions.orgId, ctx.orgId)))[0].status === "past_due");
  });
});

describe("seats", () => {
  it("syncs the Stripe seat quantity to the member count, once", async () => {
    const { ctx } = await subscribe(2);
    await addMember(ctx.orgId);
    expect(await syncSeats(ctx.orgId, "job-1")).toEqual({ from: 2, to: 3 });
    await waitFor(async () => (await db.select().from(subscriptions).where(eq(subscriptions.orgId, ctx.orgId)))[0].seats === 3);
    expect(await syncSeats(ctx.orgId, "job-2")).toBeNull();
    const state = await sim.state();
    expect(state.subscriptions[0].items.data.find((i: { quantity: number | null }) => i.quantity !== null).quantity).toBe(3);
  });
});

describe("metered overage", () => {
  it("reports each overage answer to the Stripe meter once and bills it at renewal", async () => {
    const { ctx } = await subscribe(1);
    await db.transaction(async (tx) => {
      for (let i = 0; i < 153; i++) await recordAnswerUsage(tx, ctx.orgId, crypto.randomUUID());
    });
    expect(await reportOverage()).toBe(3);
    expect(await reportOverage()).toBe(0);

    // A crash after Stripe accepted the event but before the row was marked: the resend reuses the identifier.
    const [row] = await db.select().from(usageLedger).where(eq(usageLedger.overage, true)).limit(1);
    await db.update(usageLedger).set({ reportedAt: null }).where(eq(usageLedger.id, row.id));
    expect(await reportOverage()).toBe(1);

    let state = await sim.state();
    expect(state.meter_events).toBe(3);
    expect(state.stats.meterDuplicates).toBe(1);

    await sim.post("/_sim/advance-period");
    state = await sim.state();
    const renewal = state.invoices.find((i: { billing_reason: string }) => i.billing_reason === "subscription_cycle");
    expect(renewal.amount_due).toBe(2000 + 3 * 5);
  });
});
