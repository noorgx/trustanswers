import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { ActionButton } from "@/components/action-button";
import { Logo } from "@/components/logo";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/db/client";
import { invitation, organization } from "@/db/schema";
import { acceptInvitationAction } from "@/server/actions";
import { getSession } from "@/server/context";

export const metadata = { title: "Invitation" };

export default async function Invite({ params }: PageProps<"/invite/[id]">) {
  const { id } = await params;
  const session = await getSession();
  if (!session) redirect(`/sign-up?next=/invite/${id}`);
  const [inv] = await db
    .select({ email: invitation.email, role: invitation.role, status: invitation.status, expiresAt: invitation.expiresAt, org: organization.name })
    .from(invitation)
    .innerJoin(organization, eq(organization.id, invitation.organizationId))
    .where(eq(invitation.id, id));
  const valid = inv && inv.status === "pending" && inv.expiresAt > new Date();
  const forYou = inv && inv.email.toLowerCase() === session.user.email.toLowerCase();

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-muted/40 p-6">
      <Logo />
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>{valid ? `Join ${inv.org}` : "Invitation not available"}</CardTitle>
          <CardDescription>
            {!valid
              ? "This invitation was used, canceled or has expired. Ask for a new one."
              : forYou
                ? `You were invited as ${inv.role}.`
                : `This invitation was sent to ${inv.email}. Sign in with that address to accept it.`}
          </CardDescription>
        </CardHeader>
        {valid && forYou && (
          <CardContent>
            <ActionButton action={acceptInvitationAction.bind(null, id)} className="w-full">Accept invitation</ActionButton>
          </CardContent>
        )}
      </Card>
    </div>
  );
}
