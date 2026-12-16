import { and, asc, eq, gt } from "drizzle-orm";
import { ActionButton } from "@/components/action-button";
import { ActionForm } from "@/components/form-state";
import { PageHeader } from "@/components/page-header";
import { RoleSelect } from "@/components/role-select";
import { ROLE_LABELS } from "@/lib/roles";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { db } from "@/db/client";
import { invitation, member, user } from "@/db/schema";
import { cancelInvitationAction, inviteAction, removeMemberAction } from "@/server/actions";
import { PLANS } from "@/server/billing/plans";
import { allowance } from "@/server/billing/service";
import { can, requireOrg } from "@/server/context";

export const metadata = { title: "Team" };

const ROLE_HELP = [
  ["Owner", "Everything, including billing and deleting the organization"],
  ["Admin", "Manage people and content; sees billing"],
  ["Reviewer", "Approve answers and edit the knowledge base"],
  ["Member", "Import questionnaires and draft answers"],
  ["Viewer", "Read only"],
];

export default async function Team() {
  const ctx = await requireOrg();
  const [members, invites, a] = await Promise.all([
    db.select({ id: member.id, role: member.role, userId: user.id, name: user.name, email: user.email }).from(member).innerJoin(user, eq(user.id, member.userId)).where(eq(member.organizationId, ctx.orgId)).orderBy(asc(member.createdAt)),
    db.select().from(invitation).where(and(eq(invitation.organizationId, ctx.orgId), eq(invitation.status, "pending"), gt(invitation.expiresAt, new Date()))),
    allowance(ctx.orgId),
  ]);
  const canManage = can(ctx.roles, { member: ["update"] });
  const canInvite = can(ctx.roles, { invitation: ["create"] });
  const seatsUsed = members.length + invites.length;

  return (
    <>
      <PageHeader title="Team" description={`${members.length} members, ${invites.length} pending. ${PLANS[a.plan].name} plan: up to ${PLANS[a.plan].maxSeats} seats.`} />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="flex flex-col gap-6">
          <div className="rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Member</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead className="w-24" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {members.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell>
                      <div className="font-medium">{m.name} {m.userId === ctx.userId && <span className="text-xs text-muted-foreground">(you)</span>}</div>
                      <div className="text-xs text-muted-foreground">{m.email}</div>
                    </TableCell>
                    <TableCell>
                      {m.role === "owner" || !canManage || m.userId === ctx.userId ? (
                        <Badge variant="secondary" className="font-normal">{ROLE_LABELS[m.role] ?? m.role}</Badge>
                      ) : (
                        <RoleSelect memberId={m.id} role={m.role} />
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      {canManage && m.role !== "owner" && m.userId !== ctx.userId && (
                        <ActionButton variant="ghost" size="sm" action={removeMemberAction.bind(null, m.id)} success="Member removed">Remove</ActionButton>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          {invites.length > 0 && (
            <div className="rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Pending invitation</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead className="w-24" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {invites.map((i) => (
                    <TableRow key={i.id}>
                      <TableCell>{i.email}</TableCell>
                      <TableCell>{ROLE_LABELS[i.role ?? "member"]}</TableCell>
                      <TableCell className="text-right">
                        {canInvite && <ActionButton variant="ghost" size="sm" action={cancelInvitationAction.bind(null, i.id)} success="Invitation canceled">Cancel</ActionButton>}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
        <div className="flex flex-col gap-4">
          {canInvite && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Invite people</CardTitle>
                <CardDescription>{seatsUsed} of {PLANS[a.plan].maxSeats} seats in use. Seats are billed per member.</CardDescription>
              </CardHeader>
              <CardContent>
                <ActionForm action={inviteAction} submit="Send invitation" resetOnSuccess>
                  <Field>
                    <FieldLabel htmlFor="email">Email</FieldLabel>
                    <Input id="email" name="email" type="email" required placeholder="name@company.com" />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="role">Role</FieldLabel>
                    <select id="role" name="role" defaultValue="member" className="h-8 rounded-lg border bg-background px-2 text-sm">
                      {["admin", "reviewer", "member", "viewer"].map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
                    </select>
                  </Field>
                </ActionForm>
              </CardContent>
            </Card>
          )}
          <Card size="sm">
            <CardHeader><CardTitle className="text-sm">Roles</CardTitle></CardHeader>
            <CardContent>
              <dl className="flex flex-col gap-2 text-xs">
                {ROLE_HELP.map(([r, d]) => (
                  <div key={r}><dt className="font-medium">{r}</dt><dd className="text-muted-foreground">{d}</dd></div>
                ))}
              </dl>
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
