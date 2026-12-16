"use server";
// Server actions: each checks the session and role (requireOrg), calls a service, and
// returns { error } instead of throwing, so forms can show the message.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/db/client";
import { member } from "@/db/schema";
import { auth } from "@/lib/auth";
import type { Role } from "@/lib/permissions";
import { approveAnswer, createQuestionnaire, regenerate } from "./answers/service";
import { portalUrl, startCheckout } from "./billing/service";
import { requireOrg, requireUser } from "./context";
import { AppError } from "./errors";
import { addDocument, deleteDocument } from "./kb/service";

export type ActionResult = { error?: string; ok?: boolean };

async function act(run: () => Promise<unknown>): Promise<ActionResult> {
  try {
    await run();
    return { ok: true };
  } catch (err) {
    if (err instanceof AppError) return { error: err.message };
    const msg = (err as { body?: { message?: string } })?.body?.message;
    if (msg) return { error: msg };
    console.error(err);
    return { error: "Something went wrong. Try again." };
  }
}

const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);

// ---------- onboarding ----------
export async function createOrganizationAction(_: ActionResult, form: FormData): Promise<ActionResult> {
  const name = String(form.get("name") ?? "").trim();
  if (name.length < 2) return { error: "Enter your company name." };
  const res = await act(async () => {
    await requireUser();
    const h = await headers();
    const org = await auth.api.createOrganization({ body: { name, slug: `${slugify(name)}-${Date.now().toString(36)}` }, headers: h });
    await auth.api.setActiveOrganization({ body: { organizationId: org!.id }, headers: h });
  });
  if (res.error) return res;
  redirect("/onboarding?step=knowledge");
}

const SAMPLE_DIR = path.join(process.cwd(), "corpus");

export async function loadSamplePoliciesAction(): Promise<ActionResult> {
  return act(async () => {
    const ctx = await requireOrg({ knowledge: ["write"] }, "add documents");
    const { readdir } = await import("node:fs/promises");
    const dir = path.join(SAMPLE_DIR, "northwind");
    for (const f of (await readdir(dir)).filter((x) => x.endsWith(".md")).sort()) {
      const content = await readFile(path.join(dir, f), "utf8");
      const title = content.match(/^#\s+(.+)$/m)?.[1] ?? f;
      await addDocument(ctx, { title, filename: f, content });
    }
    revalidatePath("/app/knowledge");
  });
}

export async function createSampleQuestionnaireAction(): Promise<ActionResult> {
  let id = "";
  const res = await act(async () => {
    const ctx = await requireOrg({ questionnaire: ["create"] }, "create questionnaires");
    const raw = await readFile(path.join(SAMPLE_DIR, "sample-questionnaire.csv"), "utf8");
    id = await createQuestionnaire(ctx, { title: "Vendor security review 2027", customer: "Acme Bank", raw });
  });
  if (res.error) return res;
  redirect(`/app/questionnaires/${id}`);
}

export async function switchOrganizationAction(organizationId: string) {
  await auth.api.setActiveOrganization({ body: { organizationId }, headers: await headers() });
  revalidatePath("/app", "layout");
}

// ---------- knowledge base ----------
export async function uploadDocumentAction(_: ActionResult, form: FormData): Promise<ActionResult> {
  return act(async () => {
    const ctx = await requireOrg({ knowledge: ["write"] }, "add documents");
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) throw new AppError(422, "invalid", "Choose a file to upload.");
    await addDocument(ctx, { title: String(form.get("title") ?? ""), filename: file.name, content: await file.text() });
    revalidatePath("/app/knowledge");
  });
}

export async function deleteDocumentAction(id: string): Promise<ActionResult> {
  return act(async () => {
    const ctx = await requireOrg({ knowledge: ["delete"] }, "delete documents");
    await deleteDocument(ctx, id);
    revalidatePath("/app/knowledge");
  });
}

// ---------- questionnaires ----------
export async function createQuestionnaireAction(_: ActionResult, form: FormData): Promise<ActionResult> {
  let id = "";
  const res = await act(async () => {
    const ctx = await requireOrg({ questionnaire: ["create"] }, "create questionnaires");
    const file = form.get("file");
    const raw = file instanceof File && file.size > 0 ? await file.text() : String(form.get("questions") ?? "");
    const due = String(form.get("dueDate") ?? "");
    id = await createQuestionnaire(ctx, {
      title: String(form.get("title") ?? ""),
      customer: String(form.get("customer") ?? ""),
      raw,
      dueDate: due ? new Date(`${due}T00:00:00Z`) : null,
    });
  });
  if (res.error) return res;
  redirect(`/app/questionnaires/${id}`);
}

export async function approveAnswerAction(questionId: string, version: number, answer?: string): Promise<ActionResult> {
  return act(async () => {
    const ctx = await requireOrg({ questionnaire: ["approve"] }, "approve answers");
    await approveAnswer(ctx, questionId, { version, answer });
    revalidatePath("/app/questionnaires/[id]", "page");
  });
}

export async function regenerateAction(questionId: string): Promise<ActionResult> {
  return act(async () => {
    const ctx = await requireOrg({ questionnaire: ["answer"] }, "regenerate answers");
    await regenerate(ctx, questionId);
    revalidatePath("/app/questionnaires/[id]", "page");
  });
}

// ---------- team ----------
const INVITABLE: Role[] = ["admin", "reviewer", "member", "viewer"];

export async function inviteAction(_: ActionResult, form: FormData): Promise<ActionResult> {
  return act(async () => {
    const ctx = await requireOrg({ invitation: ["create"] }, "invite people");
    const email = String(form.get("email") ?? "").trim().toLowerCase();
    const role = String(form.get("role") ?? "member") as Role;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new AppError(422, "invalid", "Enter a valid email address.");
    if (!INVITABLE.includes(role)) throw new AppError(422, "invalid", "Pick a role.");
    await auth.api.createInvitation({ body: { email, role, organizationId: ctx.orgId }, headers: await headers() });
    revalidatePath("/app/team");
  });
}

export async function cancelInvitationAction(invitationId: string): Promise<ActionResult> {
  return act(async () => {
    await requireOrg({ invitation: ["cancel"] }, "cancel invitations");
    await auth.api.cancelInvitation({ body: { invitationId }, headers: await headers() });
    revalidatePath("/app/team");
  });
}

export async function updateRoleAction(memberId: string, role: Role): Promise<ActionResult> {
  return act(async () => {
    const ctx = await requireOrg({ member: ["update"] }, "change roles");
    await auth.api.updateMemberRole({ body: { memberId, role, organizationId: ctx.orgId }, headers: await headers() });
    revalidatePath("/app/team");
  });
}

export async function removeMemberAction(memberId: string): Promise<ActionResult> {
  return act(async () => {
    const ctx = await requireOrg({ member: ["delete"] }, "remove people");
    const [m] = await db.select().from(member).where(and(eq(member.id, memberId), eq(member.organizationId, ctx.orgId)));
    if (!m) throw new AppError(404, "not_found", "Member not found.");
    await auth.api.removeMember({ body: { memberIdOrEmail: memberId, organizationId: ctx.orgId }, headers: await headers() });
    revalidatePath("/app/team");
  });
}

export async function acceptInvitationAction(invitationId: string): Promise<ActionResult> {
  const res = await act(async () => {
    await requireUser();
    const h = await headers();
    const accepted = await auth.api.acceptInvitation({ body: { invitationId }, headers: h });
    if (accepted?.member) await auth.api.setActiveOrganization({ body: { organizationId: accepted.member.organizationId }, headers: h });
  });
  if (res.error) return res;
  redirect("/app");
}

// ---------- billing ----------
export async function checkoutAction(plan: "team" | "business"): Promise<ActionResult> {
  let url = "";
  const res = await act(async () => {
    const ctx = await requireOrg({ billing: ["manage"] }, "change the plan");
    url = await startCheckout(ctx.orgId, plan);
  });
  if (res.error) return res;
  redirect(url);
}

export async function portalAction(): Promise<ActionResult> {
  let url = "";
  const res = await act(async () => {
    const ctx = await requireOrg({ billing: ["manage"] }, "manage billing");
    url = await portalUrl(ctx.orgId);
  });
  if (res.error) return res;
  redirect(url);
}
