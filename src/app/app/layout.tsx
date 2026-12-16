import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { AppSidebar } from "@/components/app-sidebar";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { db } from "@/db/client";
import { member, organization } from "@/db/schema";
import { PLANS } from "@/server/billing/plans";
import { allowance } from "@/server/billing/service";
import { getSession, orgContext } from "@/server/context";

export default async function AppLayout({ children }: LayoutProps<"/app">) {
  const session = await getSession();
  if (!session) redirect("/sign-in?next=/app");
  const orgs = await db
    .select({ id: organization.id, name: organization.name })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .where(eq(member.userId, session.user.id));
  if (orgs.length === 0) redirect("/onboarding");
  const ctx = await orgContext();
  if (!ctx) redirect("/onboarding");
  const a = await allowance(ctx.orgId);

  return (
    <SidebarProvider>
      <AppSidebar
        org={{ id: ctx.orgId, name: ctx.orgName, plan: PLANS[a.plan].name }}
        orgs={orgs}
        user={{ name: ctx.userName, email: ctx.userEmail, isAdmin: ctx.isPlatformAdmin }}
        usage={{ used: a.used, included: a.included }}
      />
      <SidebarInset>
        <header className="flex h-12 items-center gap-2 border-b px-4">
          <SidebarTrigger className="-ml-1" />
        </header>
        <div className="flex-1 p-6">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}
