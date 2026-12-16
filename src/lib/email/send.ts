// Sends through Resend when RESEND_API_KEY is set, else SMTP (Mailpit locally).
// Each idempotency key sends once: the row goes in first, so a retry after a crash finds it.
// Relative imports only: the Better Auth CLI loads this file without the "@/" alias.
import { render } from "@react-email/render";
import { eq } from "drizzle-orm";
import nodemailer from "nodemailer";
import { Resend } from "resend";
import { db } from "../../db/client";
import { sentEmails } from "../../db/schema";
import { env } from "../../server/env";
import { type TemplateName, templates } from "./templates";

const resend = env.RESEND_API_KEY ? new Resend(env.RESEND_API_KEY) : null;
const smtp = resend ? null : nodemailer.createTransport({ host: env.SMTP_HOST, port: env.SMTP_PORT, secure: false });

export async function sendEmail(input: {
  to: string;
  template: TemplateName | string;
  data: Record<string, string>;
  idempotencyKey: string;
}): Promise<"sent" | "duplicate"> {
  const make = templates[input.template as TemplateName] as (d: Record<string, string>) => {
    subject: string;
    element: React.ReactElement;
  };
  if (!make) throw new Error(`Unknown email template ${input.template}`);
  const claimed = await db
    .insert(sentEmails)
    .values({ idempotencyKey: input.idempotencyKey, to: input.to, template: input.template })
    .onConflictDoNothing()
    .returning();
  if (claimed.length === 0) return "duplicate";

  const { subject, element } = make(input.data);
  const html = await render(element);
  const text = await render(element, { plainText: true });
  try {
    let providerId: string | undefined;
    if (resend) {
      const { data, error } = await resend.emails.send(
        { from: env.EMAIL_FROM, to: input.to, subject, html, text },
        { idempotencyKey: input.idempotencyKey },
      );
      if (error) throw new Error(`Resend: ${error.message}`);
      providerId = data?.id;
    } else {
      const info = await smtp!.sendMail({ from: env.EMAIL_FROM, to: input.to, subject, html, text });
      providerId = info.messageId;
    }
    await db.update(sentEmails).set({ providerId }).where(eq(sentEmails.idempotencyKey, input.idempotencyKey));
    return "sent";
  } catch (err) {
    // Release the claim so a retry can send it.
    await db.delete(sentEmails).where(eq(sentEmails.idempotencyKey, input.idempotencyKey));
    throw err;
  }
}
