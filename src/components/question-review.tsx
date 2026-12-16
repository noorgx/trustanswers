"use client";
import { AlertTriangle, Check, FileText, Library, RefreshCw } from "lucide-react";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { ConfidenceBadge, StatusBadge } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import type { Citation } from "@/db/schema";
import { approveAnswerAction, regenerateAction } from "@/server/actions";

export interface QuestionRow {
  id: string;
  ord: number;
  section: string | null;
  text: string;
  status: string;
  answer: string | null;
  confidence: number | null;
  citations: Citation[];
  source: string | null;
  error: string | null;
  version: number;
}

const FILTERS = [
  { key: "review", label: "Needs review", match: (s: string) => s === "needs_review" || s === "failed" },
  { key: "drafted", label: "Drafted", match: (s: string) => s === "drafted" },
  { key: "approved", label: "Approved", match: (s: string) => s === "approved" },
  { key: "all", label: "All", match: () => true },
];

export function QuestionReview({ questions, canApprove, canAnswer }: { questions: QuestionRow[]; canApprove: boolean; canAnswer: boolean }) {
  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.key, questions.filter((q) => f.match(q.status)).length])), [questions]);
  const [filter, setFilter] = useState(counts.review > 0 ? "review" : "all");
  const f = FILTERS.find((x) => x.key === filter)!;
  // Lowest confidence first inside a filter: reviewers start where the risk is.
  const shown = questions
    .filter((q) => f.match(q.status))
    .sort((a, b) => (filter === "all" ? a.ord - b.ord : (a.confidence ?? -1) - (b.confidence ?? -1) || a.ord - b.ord));

  return (
    <div>
      <Tabs value={filter} onValueChange={(v) => setFilter(String(v))}>
        <TabsList>
          {FILTERS.map((x) => (
            <TabsTrigger key={x.key} value={x.key}>
              {x.label} <span className="ml-1 tabular-nums text-muted-foreground">{counts[x.key]}</span>
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      <div className="mt-4 flex flex-col gap-4">
        {shown.map((q) => (
          <QuestionCard key={`${q.id}:${q.version}:${q.status}`} q={q} canApprove={canApprove} canAnswer={canAnswer} />
        ))}
        {shown.length === 0 && <p className="py-10 text-center text-sm text-muted-foreground">Nothing here.</p>}
      </div>
    </div>
  );
}

function QuestionCard({ q, canApprove, canAnswer }: { q: QuestionRow; canApprove: boolean; canAnswer: boolean }) {
  const [text, setText] = useState(q.answer ?? "");
  const [pending, start] = useTransition();
  const edited = text.trim() !== (q.answer ?? "").trim();
  const busy = q.status === "pending";

  const run = (fn: () => Promise<{ error?: string }>, ok: string) =>
    start(async () => {
      const res = await fn();
      if (res.error) toast.error(res.error);
      else toast.success(ok);
    });

  return (
    <Card size="sm">
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div>
          <div className="mb-1 text-xs text-muted-foreground">
            {q.ord}. {q.section ?? "General"}
          </div>
          <div className="font-medium">{q.text}</div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {q.source === "library" && (
            <span className="flex items-center gap-1 text-xs text-muted-foreground"><Library className="size-3.5" /> From library</span>
          )}
          <ConfidenceBadge value={q.confidence} />
          <StatusBadge status={q.status} />
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {busy ? (
          <div className="h-16 animate-pulse rounded-md bg-muted" />
        ) : (
          <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} disabled={!canApprove || q.status === "approved"} aria-label={`Answer to question ${q.ord}`} />
        )}
        {q.error && q.status !== "approved" && (
          <p className="flex items-center gap-1.5 text-xs text-amber-800"><AlertTriangle className="size-3.5" /> {q.error}</p>
        )}
        {q.citations.length > 0 && (
          <div className="flex flex-col gap-2">
            {q.citations.map((c, i) => (
              <div key={i} className="rounded-md border bg-muted/40 px-3 py-2 text-sm">
                <div className="mb-0.5 flex items-center gap-1.5 text-xs font-medium text-muted-foreground"><FileText className="size-3.5" />{c.documentTitle}</div>
                <p className="italic">&ldquo;{c.quote}&rdquo;</p>
              </div>
            ))}
          </div>
        )}
      </CardContent>
      {q.status !== "approved" && !busy && (canApprove || canAnswer) && (
        <CardFooter className="justify-end gap-2">
          {canAnswer && (
            <Button variant="ghost" size="sm" disabled={pending} onClick={() => run(() => regenerateAction(q.id), "Drafting again")}>
              <RefreshCw className="size-3.5" /> Regenerate
            </Button>
          )}
          {canApprove && (
            <Button size="sm" disabled={pending || !text.trim()} onClick={() => run(() => approveAnswerAction(q.id, q.version, edited ? text : undefined), "Approved")}>
              <Check className="size-3.5" /> {edited ? "Save and approve" : "Approve"}
            </Button>
          )}
        </CardFooter>
      )}
    </Card>
  );
}
