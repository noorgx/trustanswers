import { Check } from "lucide-react";
import { ActionButton } from "@/components/action-button";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { checkoutAction, portalAction } from "@/server/actions";
import { OVERAGE_USD_PER_ANSWER, PLANS } from "@/server/billing/plans";
import { allowance, getSubscription, memberCount } from "@/server/billing/service";
import { stripe } from "@/server/billing/stripe";
import { can, requireOrg } from "@/server/context";

export const metadata = { title: "Billing" };
const date = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`;

export default async function Billing({ searchParams }: PageProps<"/app/billing">) {
  const ctx = await requireOrg({ billing: ["read"] }, "view billing");
  const [sub, a, seats] = await Promise.all([getSubscription(ctx.orgId), allowance(ctx.orgId), memberCount(ctx.orgId)]);
  const canManage = can(ctx.roles, { billing: ["manage"] });
  const invoices = sub.stripeCustomerId ? (await stripe.invoices.list({ customer: sub.stripeCustomerId, limit: 6 })).data : [];
  const overage = Math.max(0, a.used - a.included);
  const justPaid = Boolean((await searchParams).checkout);
  const paid = a.plan !== "free";

  return (
    <>
      <PageHeader title="Billing" description="Plan, seats and AI answer usage. Payments run through Stripe." />
      {justPaid && sub.status !== "active" && (
        <Alert className="mb-6"><AlertTitle>Payment received</AlertTitle><AlertDescription>Your plan updates as soon as Stripe confirms the subscription.</AlertDescription></Alert>
      )}
      {sub.status === "past_due" && (
        <Alert variant="destructive" className="mb-6"><AlertTitle>Payment failed</AlertTitle><AlertDescription>Update your card in the billing portal to keep AI answers running.</AlertDescription></Alert>
      )}
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardDescription>Plan</CardDescription>
            <CardTitle className="flex items-center gap-2 text-2xl">{PLANS[a.plan].name} {sub.status !== "none" && <StatusBadge status={sub.status} />}</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            {paid && sub.periodEnd ? `${sub.cancelAtPeriodEnd ? "Ends" : "Renews"} ${date.format(sub.periodEnd)}` : "No card on file"}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Seats</CardDescription>
            <CardTitle className="text-2xl tabular-nums">{paid ? sub.seats : seats}</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">{paid ? `${usd(PLANS[a.plan].seatPriceUsd * 100 * sub.seats)} a month` : `Up to ${PLANS.free.maxSeats} on Free`}</CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>AI answers since {date.format(a.periodStart)}</CardDescription>
            <CardTitle className="text-2xl tabular-nums">{a.used} <span className="text-base font-normal text-muted-foreground">/ {a.included}</span></CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            <Progress value={Math.min(100, (a.used / Math.max(1, a.included)) * 100)} />
            <span className="text-xs text-muted-foreground">
              {overage > 0 ? `${overage} extra answers, ${usd(overage * OVERAGE_USD_PER_ANSWER * 100)} on the next invoice` : a.overageAllowed ? `Extra answers $${OVERAGE_USD_PER_ANSWER.toFixed(2)} each` : "Answers stop at the allowance on Free"}
            </span>
          </CardContent>
        </Card>
      </div>

      {canManage && (
        <div className="mt-8">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-medium">{paid ? "Manage subscription" : "Upgrade"}</h2>
            {sub.stripeCustomerId && <ActionButton variant="outline" size="sm" action={portalAction}>Open billing portal</ActionButton>}
          </div>
          {!paid && (
            <div className="grid gap-4 md:grid-cols-2">
              {(["team", "business"] as const).map((p) => (
                <Card key={p} className={p === "team" ? "border-primary" : ""}>
                  <CardHeader>
                    <CardTitle className="flex items-center justify-between">{PLANS[p].name} {p === "team" && <Badge>Most teams</Badge>}</CardTitle>
                    <CardDescription>${PLANS[p].seatPriceUsd} per seat a month, {seats} seat{seats === 1 ? "" : "s"} now: ${PLANS[p].seatPriceUsd * seats} a month</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <ul className="flex flex-col gap-1.5 text-sm">
                      <li className="flex gap-2"><Check className="size-4 text-primary" />{PLANS[p].answersPerSeat} AI answers per seat a month</li>
                      <li className="flex gap-2"><Check className="size-4 text-primary" />Up to {PLANS[p].maxSeats} seats, prorated changes</li>
                      <li className="flex gap-2"><Check className="size-4 text-primary" />Extra answers ${OVERAGE_USD_PER_ANSWER.toFixed(2)} each, no hard stop</li>
                    </ul>
                  </CardContent>
                  <CardFooter>
                    <ActionButton className="w-full" variant={p === "team" ? "default" : "outline"} action={checkoutAction.bind(null, p)}>Upgrade to {PLANS[p].name}</ActionButton>
                  </CardFooter>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {invoices.length > 0 && (
        <div className="mt-8">
          <h2 className="mb-3 text-sm font-medium">Invoices</h2>
          <div className="rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow><TableHead>Date</TableHead><TableHead>Reason</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Amount</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {invoices.map((inv) => (
                  <TableRow key={inv.id}>
                    <TableCell>{date.format(new Date(inv.created * 1000))}</TableCell>
                    <TableCell className="text-muted-foreground">{inv.billing_reason === "subscription_create" ? "First payment" : "Renewal"}</TableCell>
                    <TableCell><StatusBadge status={inv.status === "paid" ? "paid" : inv.status === "open" ? "open" : "failed"} /></TableCell>
                    <TableCell className="text-right tabular-nums">{usd(inv.amount_due)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}
    </>
  );
}
