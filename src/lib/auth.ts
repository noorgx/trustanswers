import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { admin, magicLink, organization } from "better-auth/plugins";
import { db } from "../db/client";
import * as schema from "../db/schema";
import { sendEmail } from "./email/send";
import { ac, roles } from "./permissions";

export const auth = betterAuth({
  baseURL: process.env.BETTER_AUTH_URL ?? "http://localhost:3000",
  secret: process.env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, { provider: "pg", schema }),
  emailAndPassword: { enabled: true, minPasswordLength: 10 },
  session: { expiresIn: 60 * 60 * 24 * 14, updateAge: 60 * 60 * 24 },
  rateLimit: { enabled: true, window: 60, max: 100 },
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
