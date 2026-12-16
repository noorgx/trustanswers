import { Trash2 } from "lucide-react";
import { ActionButton } from "@/components/action-button";
import { AutoRefresh } from "@/components/auto-refresh";
import { ActionForm } from "@/components/form-state";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { deleteDocumentAction, loadSamplePoliciesAction, uploadDocumentAction } from "@/server/actions";
import { can, requireOrg } from "@/server/context";
import { listDocuments } from "@/server/kb/service";

export const metadata = { title: "Knowledge base" };
const fmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "UTC" });

export default async function Knowledge() {
  const ctx = await requireOrg({ knowledge: ["read"] }, "view the knowledge base");
  const docs = await listDocuments(ctx.orgId);
  const canWrite = can(ctx.roles, { knowledge: ["write"] });
  const canDelete = can(ctx.roles, { knowledge: ["delete"] });
  const passages = docs.reduce((s, d) => s + d.chunkCount, 0);

  return (
    <>
      <AutoRefresh active={docs.some((d) => d.status === "processing")} />
      <PageHeader title="Knowledge base" description={`${docs.length} documents, ${passages} passages. Answers cite only these.`} />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Document</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Passages</TableHead>
                <TableHead>Added</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {docs.map((d) => (
                <TableRow key={d.id}>
                  <TableCell>
                    <div className="font-medium">{d.title}</div>
                    <div className="text-xs text-muted-foreground">{d.error ?? d.filename}</div>
                  </TableCell>
                  <TableCell><StatusBadge status={d.status} /></TableCell>
                  <TableCell className="text-right tabular-nums">{d.chunkCount}</TableCell>
                  <TableCell className="text-muted-foreground">{fmt.format(d.createdAt)}</TableCell>
                  <TableCell>
                    {canDelete && (
                      <ActionButton variant="ghost" size="icon" aria-label={`Delete ${d.title}`} action={deleteDocumentAction.bind(null, d.id)} success="Document removed">
                        <Trash2 className="size-4" />
                      </ActionButton>
                    )}
                  </TableCell>
                </TableRow>
              ))}
              {docs.length === 0 && (
                <TableRow><TableCell colSpan={5} className="py-10 text-center text-muted-foreground">No documents yet.</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </div>
        {canWrite && (
          <div className="flex flex-col gap-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Upload a policy</CardTitle>
                <CardDescription>Markdown or text, up to 512 KB. Headings become citation labels.</CardDescription>
              </CardHeader>
              <CardContent>
                <ActionForm action={uploadDocumentAction} submit="Upload" resetOnSuccess>
                  <Field>
                    <FieldLabel htmlFor="title">Title</FieldLabel>
                    <Input id="title" name="title" placeholder="Access Control Policy" />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="file">File</FieldLabel>
                    <Input id="file" name="file" type="file" accept=".md,.markdown,.txt" required />
                    <FieldDescription>Title defaults to the file name.</FieldDescription>
                  </Field>
                </ActionForm>
              </CardContent>
            </Card>
            {docs.length === 0 && (
              <ActionButton variant="outline" action={loadSamplePoliciesAction} success="Sample policies added">Load sample policies</ActionButton>
            )}
          </div>
        )}
      </div>
    </>
  );
}
