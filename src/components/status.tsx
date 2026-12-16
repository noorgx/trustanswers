import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const tone: Record<string, string> = {
  pending: "border-zinc-300 text-zinc-600",
  processing: "border-zinc-300 text-zinc-600",
  answering: "border-sky-300 bg-sky-50 text-sky-700",
  drafted: "border-sky-300 bg-sky-50 text-sky-700",
  needs_review: "border-amber-300 bg-amber-50 text-amber-800",
  in_review: "border-amber-300 bg-amber-50 text-amber-800",
  approved: "border-emerald-300 bg-emerald-50 text-emerald-700",
  ready: "border-emerald-300 bg-emerald-50 text-emerald-700",
  active: "border-emerald-300 bg-emerald-50 text-emerald-700",
  paid: "border-emerald-300 bg-emerald-50 text-emerald-700",
  open: "border-amber-300 bg-amber-50 text-amber-800",
  failed: "border-red-300 bg-red-50 text-red-700",
  past_due: "border-red-300 bg-red-50 text-red-700",
  canceled: "border-zinc-300 text-zinc-600",
  draft: "border-zinc-300 text-zinc-600",
};

const label: Record<string, string> = { needs_review: "Needs review", in_review: "In review", past_due: "Past due" };

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  return (
    <Badge variant="outline" className={cn("font-normal capitalize", tone[status], className)}>
      {label[status] ?? status.replace(/_/g, " ")}
    </Badge>
  );
}

export function ConfidenceBadge({ value }: { value: number | null }) {
  if (value === null) return null;
  const t = value >= 0.8 ? "border-emerald-300 text-emerald-700" : value >= 0.5 ? "border-amber-300 text-amber-800" : "border-red-300 text-red-700";
  return (
    <Badge variant="outline" className={cn("font-normal tabular-nums", t)}>
      {value.toFixed(2)}
    </Badge>
  );
}
