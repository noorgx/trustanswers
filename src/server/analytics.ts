// Product events: kept in Postgres for the admin dashboard, also sent to PostHog when a key is set.
import { PostHog } from "posthog-node";
import { db } from "../db/client";
import { events } from "../db/schema";
import { env } from "./env";

const posthog = env.POSTHOG_KEY ? new PostHog(env.POSTHOG_KEY, { host: env.POSTHOG_HOST, flushAt: 20 }) : null;

export type EventName =
  | "signed_up"
  | "org_created"
  | "member_invited"
  | "document_uploaded"
  | "questionnaire_created"
  | "answer_drafted"
  | "answer_approved"
  | "questionnaire_exported"
  | "checkout_started"
  | "subscription_started"
  | "subscription_canceled";

export async function track(
  name: EventName,
  who: { orgId?: string | null; userId?: string | null },
  props: Record<string, string | number | boolean> = {},
) {
  await db.insert(events).values({ name, orgId: who.orgId ?? null, userId: who.userId ?? null, props });
  posthog?.capture({
    distinctId: who.userId ?? who.orgId ?? "anonymous",
    event: name,
    properties: props,
    groups: who.orgId ? { organization: who.orgId } : undefined,
  });
}

export async function flushAnalytics() {
  await posthog?.shutdown();
}
