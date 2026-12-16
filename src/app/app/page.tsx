import { and, count, eq, gte, isNull } from "drizzle-orm";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { db } from "@/db/client";
import { documents, questions } from "@/db/schema";
import { listQuestionnaires } from "@/server/answers/service";
import { allowance } from "@/server/billing/service";
import { requireOrg } from "@/server/context";
import { daysAgo } from "@/server/time";

export const metadata = { title: "Overview" };

export default async function Overview() {
  const ctx = await requireOrg();
  const [list, a, [docs], [approved]] = await Promise.all([
    listQuestionnaires(ctx.orgId),
    allowance(ctx.orgId),
    db.select({ n: count() }).from(documents).where(and(eq(documents.orgId, ctx.orgId), isNull(documents.deletedAt))),
    db.select({ n: count() }).from(questions).where(and(eq(questions.orgId, ctx.orgId), eq(questions.status, "approved"), gte(questions.approvedAt, daysAgo(30)))),
  ]);
  const toReview = list.reduce((s, q) => s + q.review, 0);
  const kpis = [
    { label: "Open questionnaires", value: list.filter((q) => q.status !== "approved").length },
    { label: "Answers to review", value: toReview },
    { label: "Approved, last 30 days", value: approved.n },
    { label: "Policy documents", value: docs.n },
  ];

  return (
    <>
      <PageHeader
        title={`Welcome, ${ctx.userName.split(" ")[0]}`}
        description={`${a.used} of ${a.included} AI answers used this period.`}
        actions={<Button render={<Link href="/app/questionnaires/new" />} nativeButton={false}>New questionnaire</Button>}
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((k) => (
          <Card key={k.label}>
            <CardHeader>
              <CardDescription>{k.label}</CardDescription>
              <CardTitle className="text-3xl tabular-nums">{k.value}</CardTitle>
            </CardHeader>
          </Card>
        ))}
      </div>
      {docs.n === 0 && (
        <Card className="mt-6">
          <CardHeader className="flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base">Add your policies first</CardTitle>
              <CardDescription>Answers come only from your knowledge base.</CardDescription>
            </div>
            <Button variant="outline" render={<Link href="/onboarding?step=knowledge" />} nativeButton={false}>
              Set up <ArrowRight className="size-4" />
            </Button>
          </CardHeader>
        </Card>
      )}
      <h2 className="mt-8 mb-3 text-sm font-medium">Recent questionnaires</h2>
      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Questionnaire</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Approved</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.slice(0, 6).map((q) => (
              <TableRow key={q.id}>
                <TableCell><Link href={`/app/questionnaires/${q.id}`} className="font-medium hover:underline">{q.title}</Link></TableCell>
                <TableCell>{q.customer}</TableCell>
                <TableCell><StatusBadge status={q.status} /></TableCell>
                <TableCell className="text-right tabular-nums">{q.approved} / {q.total}</TableCell>
              </TableRow>
            ))}
            {list.length === 0 && (
              <TableRow><TableCell colSpan={4} className="py-8 text-center text-muted-foreground">No questionnaires yet.</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
