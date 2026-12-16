import { Download } from "lucide-react";
import { AutoRefresh } from "@/components/auto-refresh";
import { PageHeader } from "@/components/page-header";
import { QuestionReview } from "@/components/question-review";
import { StatusBadge } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { getQuestionnaire } from "@/server/answers/service";
import { can, requireOrg } from "@/server/context";

export default async function QuestionnairePage({ params }: PageProps<"/app/questionnaires/[id]">) {
  const ctx = await requireOrg({ questionnaire: ["read"] }, "view questionnaires");
  const q = await getQuestionnaire(ctx.orgId, (await params).id);
  const total = q.questions.length;
  const pending = q.questions.filter((x) => x.status === "pending").length;
  const approved = q.questions.filter((x) => x.status === "approved").length;

  return (
    <>
      <AutoRefresh active={pending > 0} />
      <PageHeader
        title={q.title}
        description={`${q.customer} · ${total} questions`}
        actions={
          <>
            <StatusBadge status={q.status} className="self-center" />
            {can(ctx.roles, { questionnaire: ["export"] }) && (
              <Button variant="outline" render={<a href={`/api/questionnaires/${q.id}/export`} />} nativeButton={false}>
                <Download className="size-4" /> Export CSV
              </Button>
            )}
          </>
        }
      />
      <div className="mb-6 grid gap-2 rounded-lg border p-4 sm:grid-cols-3">
        <Stat label="Drafting" value={pending} />
        <Stat label="Approved" value={`${approved} / ${total}`} />
        <div className="flex flex-col justify-center gap-1.5">
          <span className="text-xs text-muted-foreground">Progress</span>
          <Progress value={total ? (approved / total) * 100 : 0} />
        </div>
      </div>
      <QuestionReview
        questions={q.questions.map((x) => ({ ...x, confidence: x.confidence === null ? null : Number(x.confidence) }))}
        canApprove={can(ctx.roles, { questionnaire: ["approve"] })}
        canAnswer={can(ctx.roles, { questionnaire: ["answer"] })}
      />
    </>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-lg font-semibold tabular-nums">{value}</div>
    </div>
  );
}
