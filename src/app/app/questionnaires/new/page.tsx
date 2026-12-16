import { ActionForm } from "@/components/form-state";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { createQuestionnaireAction } from "@/server/actions";
import { requireOrg } from "@/server/context";

export const metadata = { title: "New questionnaire" };

export default async function NewQuestionnaire() {
  await requireOrg({ questionnaire: ["create"] }, "create questionnaires");
  return (
    <>
      <PageHeader title="New questionnaire" description="Each question gets a cited draft answer from your knowledge base." />
      <Card className="max-w-2xl">
        <CardContent>
          <ActionForm action={createQuestionnaireAction} submit="Import and draft answers">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="title">Title</FieldLabel>
                <Input id="title" name="title" required placeholder="Vendor security review 2027" />
              </Field>
              <Field>
                <FieldLabel htmlFor="customer">Customer</FieldLabel>
                <Input id="customer" name="customer" required placeholder="Acme Bank" />
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor="dueDate">Due date</FieldLabel>
              <Input id="dueDate" name="dueDate" type="date" className="w-48" />
            </Field>
            <Field>
              <FieldLabel htmlFor="file">CSV file</FieldLabel>
              <Input id="file" name="file" type="file" accept=".csv,.txt" />
              <FieldDescription>A &quot;question&quot; column is required; &quot;section&quot; is optional.</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="questions">Or paste questions, one per line</FieldLabel>
              <Textarea id="questions" name="questions" rows={8} placeholder={"Is multi-factor authentication required for all employees?\nWhat are your RPO and RTO?"} />
            </Field>
          </ActionForm>
        </CardContent>
      </Card>
    </>
  );
}
