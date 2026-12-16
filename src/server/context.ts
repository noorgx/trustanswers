// Who is asking, in which organization, with which role. Every server action and route
// handler starts here: the proxy only redirects, it does not authorize.
import { and, asc, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { db } from "@/db/client";
import { member, organization } from "@/db/schema";
import { auth } from "@/lib/auth";
import { roles, type Role, type statements } from "@/lib/permissions";
import { forbidden, unauthorized } from "./errors";

type Statements = typeof statements;
export type Permission = { [K in keyof Statements]?: Statements[K][number][] };

export interface OrgContext {
  userId: string;
  userEmail: string;
  userName: string;
  orgId: string;
  orgName: string;
  orgSlug: string;
  roles: Role[];
  isPlatformAdmin: boolean;
}

export function can(userRoles: Role[], permission: Permission): boolean {
  return userRoles.some((r) => roles[r]?.authorize(permission as never).success);
}

export async function getSession() {
  return auth.api.getSession({ headers: await headers() });
}

export async function requireUser() {
  const session = await getSession();
  if (!session) throw unauthorized();
  return session;
}

export async function orgContext(): Promise<OrgContext | null> {
  const session = await getSession();
  if (!session) return null;
  // The active org is set when the session is created. A session from before the user joined
  // any org has none: fall back to the first membership, read only (no writes during render).
  const active = session.session.activeOrganizationId;
  const rows = await db
    .select({ orgId: member.organizationId, role: member.role, name: organization.name, slug: organization.slug })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .where(active ? and(eq(member.organizationId, active), eq(member.userId, session.user.id)) : eq(member.userId, session.user.id))
    .orderBy(asc(member.createdAt))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  return {
    userId: session.user.id,
    userEmail: session.user.email,
    userName: session.user.name,
    orgId: row.orgId,
    orgName: row.name,
    orgSlug: row.slug,
    roles: row.role.split(",").map((r) => r.trim()) as Role[],
    isPlatformAdmin: session.user.role === "admin",
  };
}

export async function requireOrg(permission?: Permission, what = "do that"): Promise<OrgContext> {
  const ctx = await orgContext();
  if (!ctx) throw unauthorized();
  if (permission && !can(ctx.roles, permission)) throw forbidden(what);
  return ctx;
}
