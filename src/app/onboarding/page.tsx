import { Check } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionButton } from "@/components/action-button";
import { ActionForm } from "@/components/form-state";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { createOrganizationAction, createSampleQuestionnaireAction, loadSamplePoliciesAction } from "@/server/actions";
import { getSession, orgContext } from "@/server/context";
import { listDocuments } from "@/server/kb/service";

export const metadata = { title: "Get started" };

const STEPS = [
  { key: "company", label: "Company" },
  { key: "knowledge", label: "Policies" },
  { key: "questionnaire", label: "First questionnaire" },
] as const;

export default async function Onboarding({ searchParams }: PageProps<"/onboarding">) {
  const session = await getSession();
  if (!session) redirect("/sign-in?next=/onboarding");
  const ctx = await orgContext();
  const requested = (await searchParams).step;
  const step = !ctx ? "company" : requested === "questionnaire" ? "questionnaire" : "knowledge";
  const docs = ctx ? await listDocuments(ctx.orgId) : [];
  const current = STEPS.findIndex((s) => s.key === step);

  return (
    <div className="flex min-h-screen flex-col items-center bg-muted/40 px-6 py-12">
      <Logo />
      <ol className="mt-8 flex items-center gap-3 text-sm">
        {STEPS.map((s, i) => (
          <li key={s.key} className="flex items-center gap-3">
            <span className={cn("flex size-6 items-center justify-center rounded-full border text-xs", i < current && "border-primary bg-primary text-primary-foreground", i === current && "border-primary text-primary")}>
              {i < current ? <Check className="size-3.5" /> : i + 1}
            </span>
            <span className={cn(i === current ? "font-medium" : "text-muted-foreground")}>{s.label}</span>
            {i < STEPS.length - 1 && <span className="h-px w-8 bg-border" />}
          </li>
        ))}
      </ol>

      <Card className="mt-8 w-full max-w-lg">
        {step === "company" && (
          <>
            <CardHeader>
              <CardTitle>Name your workspace</CardTitle>
              <CardDescription>Usually your company name. You can invite your team next.</CardDescription>
            </CardHeader>
            <CardContent>
              <ActionForm action={createOrganizationAction} submit="Continue">
                <Field>
                  <FieldLabel htmlFor="name">Company name</FieldLabel>
                  <Input id="name" name="name" required placeholder="Northwind Ledger" />
                </Field>
              </ActionForm>
            </CardContent>
          </>
        )}
        {step === "knowledge" && (
          <>
            <CardHeader>
              <CardTitle>Add your security policies</CardTitle>
              <CardDescription>Answers come only from these documents. Markdown or plain text.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {docs.length > 0 ? (
                <p className="text-sm">{docs.length} documents added. Processing runs in the background.</p>
              ) : (
                <Field>
                  <FieldDescription>No policies at hand? Load the sample pack for Northwind Ledger, a fictional fintech company (8 documents).</FieldDescription>
                </Field>
              )}
              <div className="flex flex-wrap gap-2">
                {docs.length === 0 && (
                  <ActionButton action={loadSamplePoliciesAction} success="Sample policies added">Load sample policies</ActionButton>
                )}
                <Button variant="outline" render={<Link href="/app/knowledge" />} nativeButton={false}>Upload my own</Button>
                {docs.length > 0 && <Button render={<Link href="/onboarding?step=questionnaire" />} nativeButton={false}>Continue</Button>}
              </div>
            </CardContent>
          </>
        )}
        {step === "questionnaire" && (
          <>
            <CardHeader>
              <CardTitle>Answer your first questionnaire</CardTitle>
              <CardDescription>Try the sample: 20 questions from a bank&apos;s vendor review, or paste your own.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <ActionButton action={createSampleQuestionnaireAction}>Answer the sample questionnaire</ActionButton>
              <Button variant="outline" render={<Link href="/app/questionnaires/new" />} nativeButton={false}>Import my own</Button>
            </CardContent>
          </>
        )}
      </Card>
      {ctx && <Link href="/app" className="mt-6 text-sm text-muted-foreground underline">Skip to the app</Link>}
    </div>
  );
}
