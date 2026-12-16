import type Stripe from "stripe";
import { afterStripeEvent, handleStripeEvent } from "@/server/billing/service";
import { stripe } from "@/server/billing/stripe";
import { env } from "@/server/env";

// Stripe signs the raw body; parse nothing before verifying it.
export async function POST(req: Request) {
  const raw = await req.text();
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(raw, req.headers.get("stripe-signature") ?? "", env.STRIPE_WEBHOOK_SECRET);
  } catch {
    return Response.json({ error: "invalid signature" }, { status: 400 });
  }
  const result = await handleStripeEvent(event);
  if (result === "applied") await afterStripeEvent(event);
  return Response.json({ received: true, result });
}
