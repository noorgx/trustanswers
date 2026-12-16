import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { listQuestionnaires } from "@/server/answers/service";
import { requireOrg } from "@/server/context";

export const metadata = { title: "Questionnaires" };
const fmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

export default async function Questionnaires() {
  const ctx = await requireOrg({ questionnaire: ["read"] }, "view questionnaires");
  const list = await listQuestionnaires(ctx.orgId);
  return (
    <>
      <PageHeader
        title="Questionnaires"
        description="Customer security reviews, from import to approved export."
        actions={<Button render={<Link href="/app/questionnaires/new" />} nativeButton={false}>New questionnaire</Button>}
      />
      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Questionnaire</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="w-48">Progress</TableHead>
              <TableHead>Needs review</TableHead>
              <TableHead>Due</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.map((q) => (
              <TableRow key={q.id}>
                <TableCell><Link href={`/app/questionnaires/${q.id}`} className="font-medium hover:underline">{q.title}</Link></TableCell>
                <TableCell>{q.customer}</TableCell>
                <TableCell><StatusBadge status={q.status} /></TableCell>
                <TableCell>
                  <div className="flex items-center gap-2">
                    <Progress value={q.total ? (q.approved / q.total) * 100 : 0} className="w-24" />
                    <span className="text-xs tabular-nums text-muted-foreground">{q.approved}/{q.total}</span>
                  </div>
                </TableCell>
                <TableCell className="tabular-nums">{q.review}</TableCell>
                <TableCell className="text-muted-foreground">{q.dueDate ? fmt.format(q.dueDate) : "-"}</TableCell>
              </TableRow>
            ))}
            {list.length === 0 && (
              <TableRow><TableCell colSpan={6} className="py-10 text-center text-muted-foreground">No questionnaires yet. Import one to get draft answers.</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
