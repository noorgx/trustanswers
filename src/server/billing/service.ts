// Billing: Checkout, the customer portal, seat sync, webhook inbox, AI answer quota and
// metered overage. Stripe is the source of truth; the subscriptions row is its mirror.
import { and, count, eq, gte, isNull, sql } from "drizzle-orm";
import type Stripe from "stripe";
import { db } from "@/db/client";
import { member, organization, stripeEvents, subscriptions, usageLedger, user } from "@/db/schema";
import { env } from "../env";
import { conflict, quotaExceeded } from "../errors";
import {
  freePeriodStart,
  includedAnswers,
  METER_EVENT_NAME,
  OVERAGE_PRICE_LOOKUP_KEY,
  PLANS,
  type Plan,
  planFromLookupKey,
} from "./plans";
import { priceByLookupKey, stripe } from "./stripe";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function getSubscription(orgId: string) {
  const [row] = await db.select().from(subscriptions).where(eq(subscriptions.orgId, orgId));
  if (row) return row;
  const [created] = await db.insert(subscriptions).values({ orgId }).onConflictDoNothing().returning();
  return created ?? (await db.select().from(subscriptions).where(eq(subscriptions.orgId, orgId)))[0];
}

export async function memberCount(orgId: string, tx: Tx | typeof db = db): Promise<number> {
  const [row] = await tx.select({ n: count() }).from(member).where(eq(member.organizationId, orgId));
  return row.n;
}

async function ensureCustomer(orgId: string): Promise<string> {
  const sub = await getSubscription(orgId);
  if (sub.stripeCustomerId) return sub.stripeCustomerId;
  const [org] = await db.select().from(organization).where(eq(organization.id, orgId));
  // Idempotency key per org: a double click or a retry creates one customer, not two.
  const customer = await stripe.customers.create(
    { name: org.name, metadata: { org_id: orgId } },
    { idempotencyKey: `customer:${orgId}` },
  );
  await db.update(subscriptions).set({ stripeCustomerId: customer.id }).where(eq(subscriptions.orgId, orgId));
  return customer.id;
}

export async function startCheckout(orgId: string, plan: Exclude<Plan, "free">): Promise<string> {
  const sub = await getSubscription(orgId);
  if (sub.stripeSubscriptionId && sub.status !== "canceled") {
    throw conflict("This organization already has a subscription. Change it in the billing portal.");
  }
  const customer = await ensureCustomer(orgId);
  const seats = await memberCount(orgId);
  const seatPrice = await priceByLookupKey(PLANS[plan].stripeSeatLookupKey!);
  const overagePrice = await priceByLookupKey(OVERAGE_PRICE_LOOKUP_KEY);
  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer,
    client_reference_id: orgId,
    line_items: [{ price: seatPrice.id, quantity: seats }, { price: overagePrice.id }],
    subscription_data: { metadata: { org_id: orgId } },
    success_url: `${env.APP_URL}/app/billing?checkout={CHECKOUT_SESSION_ID}`,
    cancel_url: `${env.APP_URL}/app/billing`,
  });
  return session.url!;
}

export async function portalUrl(orgId: string): Promise<string> {
  const customer = await ensureCustomer(orgId);
  const session = await stripe.billingPortal.sessions.create({ customer, return_url: `${env.APP_URL}/app/billing` });
  return session.url;
}

// Desired-state seat sync: runs as a job after members change; reads the real member count
// and sets the Stripe quantity to match. Safe to run twice; skipped when already equal.
export async function syncSeats(orgId: string, jobId: string): Promise<{ from: number; to: number } | null> {
  const sub = await getSubscription(orgId);
  const seats = await memberCount(orgId);
  if (!sub.stripeSubscriptionId || !sub.seatItemId || sub.status === "canceled") {
    await db.update(subscriptions).set({ seats, updatedAt: new Date() }).where(eq(subscriptions.orgId, orgId));
    return null;
  }
  if (sub.seats === seats) return null;
  await stripe.subscriptions.update(
    sub.stripeSubscriptionId,
    { items: [{ id: sub.seatItemId, quantity: seats }], proration_behavior: "create_prorations" },
    { idempotencyKey: `seats:${orgId}:${jobId}` },
  );
  return { from: sub.seats, to: seats };
}

// ---------- webhooks ----------
export type WebhookResult = "applied" | "duplicate" | "ignored";

export async function handleStripeEvent(event: Stripe.Event): Promise<WebhookResult> {
  return db.transaction(async (tx) => {
    // Inbox: the first delivery inserts the row; later deliveries of the same event stop here.
    const inserted = await tx
      .insert(stripeEvents)
      .values({ eventId: event.id, type: event.type })
      .onConflictDoNothing()
      .returning({ id: stripeEvents.eventId });
    if (inserted.length === 0) return "duplicate";

    switch (event.type) {
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted": {
        // Events can arrive out of order: always apply the subscription as it is now.
        const id = (event.data.object as Stripe.Subscription).id;
        const live = await stripe.subscriptions.retrieve(id);
        await applySubscription(tx, live);
        return "applied";
      }
      case "invoice.payment_failed": {
        const customer = (event.data.object as Stripe.Invoice).customer as string;
        await tx
          .update(subscriptions)
          .set({ status: "past_due", updatedAt: new Date() })
          .where(eq(subscriptions.stripeCustomerId, customer));
        return "applied";
      }
      default:
        return "ignored";
    }
  });
}

const STATUS: Record<string, "active" | "trialing" | "past_due" | "canceled"> = {
  active: "active",
  trialing: "trialing",
  past_due: "past_due",
  canceled: "canceled",
  unpaid: "canceled",
  incomplete_expired: "canceled",
  incomplete: "past_due",
  paused: "past_due",
};

async function applySubscription(tx: Tx, s: Stripe.Subscription) {
  const orgId = s.metadata.org_id;
  if (!orgId) return;
  const seatItem = s.items.data.find((i) => i.price.recurring?.usage_type === "licensed");
  const plan = planFromLookupKey(seatItem?.price.lookup_key) ?? "team";
  // Stripe has more states than the app needs; map them to the ones that change access.
  const status = STATUS[s.status] ?? "past_due";
  const ended = status === "canceled";
  await tx
    .insert(subscriptions)
    .values({ orgId })
    .onConflictDoNothing();
  await tx
    .update(subscriptions)
    .set({
      plan: ended ? "free" : plan,
      status,
      seats: seatItem?.quantity ?? 1,
      stripeCustomerId: s.customer as string,
      stripeSubscriptionId: ended ? null : s.id,
      seatItemId: ended ? null : (seatItem?.id ?? null),
      periodStart: seatItem ? new Date(seatItem.current_period_start * 1000) : null,
      periodEnd: seatItem ? new Date(seatItem.current_period_end * 1000) : null,
      cancelAtPeriodEnd: s.cancel_at_period_end,
      updatedAt: new Date(),
    })
    .where(eq(subscriptions.orgId, orgId));
}

// ---------- quota ----------
export interface Allowance {
  plan: Plan;
  periodStart: Date;
  used: number;
  included: number;
  overageAllowed: boolean;
}

export async function allowance(orgId: string, tx: Tx | typeof db = db): Promise<Allowance> {
  const [sub] = await tx.select().from(subscriptions).where(eq(subscriptions.orgId, orgId));
  const paid = sub && sub.plan !== "free" && (sub.status === "active" || sub.status === "trialing");
  const plan: Plan = paid ? sub.plan : "free";
  const periodStart = paid && sub.periodStart ? sub.periodStart : freePeriodStart();
  const seats = paid ? sub.seats : 1;
  const [used] = await tx
    .select({ n: count() })
    .from(usageLedger)
    .where(and(eq(usageLedger.orgId, orgId), gte(usageLedger.periodStart, periodStart)));
  return { plan, periodStart, used: used.n, included: includedAnswers(plan, seats), overageAllowed: PLANS[plan].overage };
}

// Records one billable answer inside the caller's transaction. A per-org advisory lock makes
// the check and the insert one step, so two workers cannot both take the last free answer.
// Returns false when the question was already counted (a retry): no double billing.
export async function recordAnswerUsage(tx: Tx, orgId: string, questionId: string): Promise<boolean> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${orgId}))`);
  const a = await allowance(orgId, tx);
  const overage = a.used >= a.included;
  if (overage && !a.overageAllowed) {
    throw quotaExceeded(`The ${PLANS[a.plan].name} plan includes ${a.included} AI answers a month. Upgrade to keep going.`);
  }
  const rows = await tx
    .insert(usageLedger)
    .values({ orgId, questionId, periodStart: a.periodStart, overage })
    .onConflictDoNothing()
    .returning({ id: usageLedger.id });
  return rows.length > 0;
}

// Sends unreported overage answers to the Stripe meter. The ledger id is the meter event
// identifier, so a crash between send and mark resends the same identifier and Stripe counts it once.
export async function reportOverage(limit = 100): Promise<number> {
  return db.transaction(async (tx) => {
    const rows = await tx
      .select({ id: usageLedger.id, orgId: usageLedger.orgId, createdAt: usageLedger.createdAt, customer: subscriptions.stripeCustomerId })
      .from(usageLedger)
      .innerJoin(subscriptions, eq(subscriptions.orgId, usageLedger.orgId))
      .where(and(eq(usageLedger.overage, true), isNull(usageLedger.reportedAt)))
      .limit(limit)
      .for("update", { of: usageLedger, skipLocked: true });
    for (const r of rows) {
      if (!r.customer) continue;
      await stripe.billing.meterEvents.create({
        event_name: METER_EVENT_NAME,
        identifier: r.id,
        timestamp: Math.floor(r.createdAt.getTime() / 1000),
        payload: { stripe_customer_id: r.customer, value: "1" },
      });
      await tx.update(usageLedger).set({ reportedAt: new Date() }).where(eq(usageLedger.id, r.id));
    }
    return rows.length;
  });
}

// Side effects that run after the event's transaction commits: emails and analytics.
// They run only for the first delivery ("applied"), so a redelivered event does not email twice.
export async function afterStripeEvent(event: Stripe.Event) {
  if (event.type === "invoice.payment_failed") {
    const customer = (event.data.object as Stripe.Invoice).customer as string;
    const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.stripeCustomerId, customer));
    if (!sub) return;
    const { sendEmail } = await import("@/lib/email/send");
    const owners = await db
      .select({ email: user.email, org: organization.name })
      .from(member)
      .innerJoin(user, eq(user.id, member.userId))
      .innerJoin(organization, eq(organization.id, member.organizationId))
      .where(and(eq(member.organizationId, sub.orgId), eq(member.role, "owner")));
    for (const o of owners) {
      await sendEmail({
        to: o.email,
        template: "payment-failed",
        data: { url: `${env.APP_URL}/app/billing`, organization: o.org },
        idempotencyKey: `payment-failed:${event.id}:${o.email}`,
      });
    }
  }
  if (event.type === "customer.subscription.created" || event.type === "customer.subscription.deleted") {
    const s = event.data.object as Stripe.Subscription;
    const { track } = await import("../analytics");
    await track(event.type.endsWith("created") ? "subscription_started" : "subscription_canceled", { orgId: s.metadata.org_id ?? null });
  }
}
