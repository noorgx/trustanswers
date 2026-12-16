import Stripe from "stripe";
import { env } from "../env";

// One client. STRIPE_API_BASE points it at the local Billing simulator; unset, it talks to Stripe.
function make(): Stripe {
  if (!env.STRIPE_API_BASE) return new Stripe(env.STRIPE_SECRET_KEY, { maxNetworkRetries: 2 });
  const url = new URL(env.STRIPE_API_BASE);
  return new Stripe(env.STRIPE_SECRET_KEY, {
    host: url.hostname,
    port: url.port,
    protocol: url.protocol.replace(":", "") as "http" | "https",
    maxNetworkRetries: 2,
  });
}

const g = globalThis as unknown as { stripe?: Stripe };
export const stripe = g.stripe ?? make();
if (process.env.NODE_ENV !== "production") g.stripe = stripe;

// Prices by lookup key, cached for the life of the process (they change by deploy, not at runtime).
let priceCache: Map<string, Stripe.Price> | null = null;
export async function priceByLookupKey(key: string): Promise<Stripe.Price> {
  if (!priceCache) {
    const list = await stripe.prices.list({ active: true, limit: 100 });
    priceCache = new Map(list.data.filter((p) => p.lookup_key).map((p) => [p.lookup_key as string, p]));
  }
  const price = priceCache.get(key);
  if (!price) throw new Error(`No active Stripe price with lookup key ${key}`);
  return price;
}
