import { sql } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Logo } from "@/components/logo";
import { StatusBadge } from "@/components/status";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { db } from "@/db/client";
import { PLANS, type Plan } from "@/server/billing/plans";
import { getSession } from "@/server/context";

export const metadata = { title: "Admin" };

const FUNNEL = [
  ["signed_up", "Signed up", "user_id"],
  ["org_created", "Created a workspace", "org_id"],
  ["document_uploaded", "Added a policy", "org_id"],
  ["questionnaire_created", "Imported a questionnaire", "org_id"],
  ["answer_approved", "Approved an answer", "org_id"],
  ["subscription_started", "Started a paid plan", "org_id"],
] as const;

const money = (n: number) => "$" + n.toLocaleString("en-US");

export default async function Admin() {
  const session = await getSession();
  if (!session) redirect("/sign-in?next=/admin");
  if (session.user.role !== "admin") redirect("/app");

  const [totals] = (
    await db.execute<{ users: number; users_7d: number; orgs: number; paying: number; answers_30d: number; approved_30d: number }>(sql`
      select (select count(*) from "user")::int as users,
             (select count(*) from "user" where created_at > now() - interval '7 days')::int as users_7d,
             (select count(*) from organization)::int as orgs,
             (select count(*) from subscriptions where plan <> 'free' and status in ('active','trialing'))::int as paying,
             (select count(*) from usage_ledger where created_at > now() - interval '30 days')::int as answers_30d,
             (select count(*) from questions where status = 'approved' and approved_at > now() - interval '30 days')::int as approved_30d`)
  ).rows;
  const mrrRows = (
    await db.execute<{ plan: Plan; seats: number }>(
      sql`select plan, sum(seats)::int as seats from subscriptions where plan <> 'free' and status in ('active','trialing','past_due') group by plan`,
    )
  ).rows;
  const mrr = mrrRows.reduce((s, r) => s + PLANS[r.plan].seatPriceUsd * r.seats, 0);
  const funnel = await Promise.all(
    FUNNEL.map(async ([name, label, key]) => {
      const [r] = (
        await db.execute<{ n: number }>(
          sql`select count(distinct ${sql.raw(key)})::int as n from events where name = ${name} and at > now() - interval '30 days'`,
        )
      ).rows;
      return { label, n: r.n };
    }),
  );
  const orgs = (
    await db.execute<{ id: string; name: string; created_at: Date; members: number; plan: string; status: string; answers: number; questionnaires: number }>(sql`
      select o.id, o.name, o.created_at,
             (select count(*) from member m where m.organization_id = o.id)::int as members,
             coalesce(s.plan::text, 'free') as plan, coalesce(s.status::text, 'none') as status,
             (select count(*) from usage_ledger u where u.org_id = o.id and u.created_at > now() - interval '30 days')::int as answers,
             (select count(*) from questionnaires q where q.org_id = o.id)::int as questionnaires
      from organization o left join subscriptions s on s.org_id = o.id
      order by o.created_at desc limit 50`)
  ).rows;

  const kpis = [
    { label: "MRR", value: money(mrr) },
    { label: "Paying organizations", value: `${totals.paying} / ${totals.orgs}` },
    { label: "Users (new in 7 days)", value: `${totals.users} (${totals.users_7d})` },
    { label: "AI answers, 30 days", value: totals.answers_30d },
    { label: "Approved answers, 30 days", value: totals.approved_30d },
  ];
  const top = Math.max(1, funnel[0].n);
  const date = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

  return (
    <div className="min-h-screen bg-muted/30">
      <header className="border-b bg-background">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-6">
          <div className="flex items-center gap-3">
            <Logo href="/admin" />
            <span className="text-sm text-muted-foreground">Platform admin</span>
          </div>
          <Link href="/app" className="text-sm underline">
            Back to app
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-6 py-8">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {kpis.map((k) => (
            <Card key={k.label} size="sm">
              <CardHeader>
                <CardDescription>{k.label}</CardDescription>
                <CardTitle className="text-2xl tabular-nums">{k.value}</CardTitle>
              </CardHeader>
            </Card>
          ))}
        </div>

        <h2 className="mt-8 mb-3 text-sm font-medium">Activation funnel, last 30 days</h2>
        <div className="rounded-lg border bg-background">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Step</TableHead>
                <TableHead className="text-right">Count</TableHead>
                <TableHead className="text-right">Of sign-ups</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {funnel.map((f) => (
                <TableRow key={f.label}>
                  <TableCell>{f.label}</TableCell>
                  <TableCell className="text-right tabular-nums">{f.n}</TableCell>
                  <TableCell className="text-right tabular-nums">{Math.round((f.n / top) * 100)}%</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        <h2 className="mt-8 mb-3 text-sm font-medium">Organizations</h2>
        <div className="rounded-lg border bg-background">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Organization</TableHead>
                <TableHead>Created</TableHead>
                <TableHead>Plan</TableHead>
                <TableHead className="text-right">Members</TableHead>
                <TableHead className="text-right">Questionnaires</TableHead>
                <TableHead className="text-right">AI answers, 30 d</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {orgs.map((o) => (
                <TableRow key={o.id}>
                  <TableCell className="font-medium">{o.name}</TableCell>
                  <TableCell className="text-muted-foreground">{date.format(new Date(o.created_at))}</TableCell>
                  <TableCell className="capitalize">
                    <span className="flex items-center gap-2">
                      {o.plan} {o.status !== "none" && <StatusBadge status={o.status} />}
                    </span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{o.members}</TableCell>
                  <TableCell className="text-right tabular-nums">{o.questionnaires}</TableCell>
                  <TableCell className="text-right tabular-nums">{o.answers}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </main>
    </div>
  );
}
