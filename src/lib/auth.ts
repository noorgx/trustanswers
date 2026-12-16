import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { and, asc, count, eq, gt } from "drizzle-orm";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { admin, magicLink, organization } from "better-auth/plugins";
import { db } from "../db/client";
import * as schema from "../db/schema";
import { track } from "../server/analytics";
import { PLANS } from "../server/billing/plans";
import { enqueueSeatSync } from "../server/jobs/queue";
import { sendEmail } from "./email/send";
import { ac, roles } from "./permissions";

export const auth = betterAuth({
  baseURL: process.env.BETTER_AUTH_URL ?? "http://localhost:3000",
  secret: process.env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, { provider: "pg", schema }),
  emailAndPassword: { enabled: true, minPasswordLength: 10 },
  session: { expiresIn: 60 * 60 * 24 * 14, updateAge: 60 * 60 * 24 },
  rateLimit: { enabled: true, window: 60, max: 100 },
  databaseHooks: {
    user: { create: { after: async (u) => track("signed_up", { userId: u.id }) } },
    // A new session starts in the user's first organization, so the first page after sign-in
    // already has an org context (pages and layouts render in parallel; neither may set it).
    session: {
      create: {
        before: async (session) => {
          const [m] = await db
            .select({ orgId: schema.member.organizationId })
            .from(schema.member)
            .where(eq(schema.member.userId, session.userId))
            .orderBy(asc(schema.member.createdAt))
            .limit(1);
          return { data: { ...session, activeOrganizationId: m?.orgId ?? null } };
        },
      },
    },
  },
  plugins: [
    magicLink({
      expiresIn: 60 * 15,
      sendMagicLink: async ({ email, url }) => {
        await sendEmail({ to: email, template: "magic-link", data: { url }, idempotencyKey: `magic:${email}:${url.slice(-16)}` });
      },
    }),
    organization({
      ac,
      roles,
      creatorRole: "owner",
      organizationHooks: {
        afterCreateOrganization: async ({ organization: org, member: m }) => {
          await db.insert(schema.subscriptions).values({ orgId: org.id }).onConflictDoNothing();
          await track("org_created", { orgId: org.id, userId: m.userId });
        },
        // Seats = members. Stop invites the plan cannot pay for (members + open invitations).
        beforeCreateInvitation: async ({ invitation: inv }) => {
          const [sub] = await db.select().from(schema.subscriptions).where(eq(schema.subscriptions.orgId, inv.organizationId));
          const plan = sub && sub.status !== "canceled" ? sub.plan : "free";
          const [{ members }] = await db.select({ members: count() }).from(schema.member).where(eq(schema.member.organizationId, inv.organizationId));
          const [{ open }] = await db
            .select({ open: count() })
            .from(schema.invitation)
            .where(and(eq(schema.invitation.organizationId, inv.organizationId), eq(schema.invitation.status, "pending"), gt(schema.invitation.expiresAt, new Date())));
          if (members + open >= PLANS[plan].maxSeats) {
            throw new APIError("FORBIDDEN", { message: `The ${PLANS[plan].name} plan allows ${PLANS[plan].maxSeats} seats. Upgrade to invite more people.` });
          }
        },
        afterCreateInvitation: async ({ invitation: inv }) => {
          await track("member_invited", { orgId: inv.organizationId, userId: inv.inviterId }, { role: inv.role });
        },
        afterAcceptInvitation: async ({ organization: org }) => {
          await enqueueSeatSync(org.id);
        },
        afterAddMember: async ({ organization: org }) => {
          await enqueueSeatSync(org.id);
        },
        afterRemoveMember: async ({ organization: org }) => {
          await enqueueSeatSync(org.id);
        },
      },
      invitationExpiresIn: 60 * 60 * 24 * 7,
      sendInvitationEmail: async ({ id, email, role, organization, inviter }) => {
        const url = `${process.env.BETTER_AUTH_URL ?? "http://localhost:3000"}/invite/${id}`;
        await sendEmail({
          to: email,
          template: "invitation",
          data: { url, role, organization: organization.name, inviter: inviter.user.name || inviter.user.email },
          idempotencyKey: `invite:${id}`,
        });
      },
    }),
    // Platform staff: user.role = "admin" opens /admin.
    admin(),
    nextCookies(),
  ],
});

export type Session = typeof auth.$Infer.Session;
