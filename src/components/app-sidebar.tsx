"use client";
import { BookOpen, ChevronsUpDown, CreditCard, FileQuestion, LayoutDashboard, LogOut, Shield, Users } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Progress } from "@/components/ui/progress";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { authClient } from "@/lib/auth-client";
import { switchOrganizationAction } from "@/server/actions";

const NAV = [
  { href: "/app", label: "Overview", icon: LayoutDashboard, exact: true },
  { href: "/app/questionnaires", label: "Questionnaires", icon: FileQuestion },
  { href: "/app/knowledge", label: "Knowledge base", icon: BookOpen },
  { href: "/app/team", label: "Team", icon: Users },
  { href: "/app/billing", label: "Billing", icon: CreditCard },
];

export function AppSidebar(props: {
  org: { id: string; name: string; plan: string };
  orgs: { id: string; name: string }[];
  user: { name: string; email: string; isAdmin: boolean };
  usage: { used: number; included: number };
}) {
  const pathname = usePathname();
  const router = useRouter();
  const initials = props.user.name.split(" ").map((p) => p[0]).join("").slice(0, 2).toUpperCase() || "U";
  const pct = Math.min(100, Math.round((props.usage.used / Math.max(1, props.usage.included)) * 100));

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger render={<SidebarMenuButton size="lg" />}>
                <span className="flex aspect-square size-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
                  <Shield className="size-4" />
                </span>
                <span className="grid flex-1 text-left text-sm leading-tight">
                  <span className="truncate font-medium">{props.org.name}</span>
                  <span className="truncate text-xs text-muted-foreground">{props.org.plan} plan</span>
                </span>
                <ChevronsUpDown className="ml-auto size-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent className="min-w-56" align="start">
                <DropdownMenuGroup>
                  <DropdownMenuLabel>Organizations</DropdownMenuLabel>
                  {props.orgs.map((o) => (
                    <DropdownMenuItem key={o.id} onClick={() => switchOrganizationAction(o.id).then(() => router.refresh())}>
                      {o.name}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuItem render={<Link href="/onboarding" />}>New organization</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Workspace</SidebarGroupLabel>
          <SidebarMenu>
            {NAV.map((n) => (
              <SidebarMenuItem key={n.href}>
                <SidebarMenuButton
                  render={<Link href={n.href} />}
                  isActive={n.exact ? pathname === n.href : pathname.startsWith(n.href)}
                  tooltip={n.label}
                >
                  <n.icon />
                  <span>{n.label}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
            {props.user.isAdmin && (
              <SidebarMenuItem>
                <SidebarMenuButton render={<Link href="/admin" />} tooltip="Admin">
                  <Shield />
                  <span>Admin</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            )}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <div className="rounded-md border p-3 text-xs group-data-[collapsible=icon]:hidden">
          <div className="mb-2 flex justify-between">
            <span className="text-muted-foreground">AI answers this period</span>
            <span className="font-medium tabular-nums">
              {props.usage.used} / {props.usage.included}
            </span>
          </div>
          <Progress value={pct} />
        </div>
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger render={<SidebarMenuButton size="lg" />}>
                <Avatar className="size-8 rounded-md">
                  <AvatarFallback className="rounded-md">{initials}</AvatarFallback>
                </Avatar>
                <span className="grid flex-1 text-left text-sm leading-tight">
                  <span className="truncate font-medium">{props.user.name}</span>
                  <span className="truncate text-xs text-muted-foreground">{props.user.email}</span>
                </span>
                <ChevronsUpDown className="ml-auto size-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent className="min-w-56" align="end" side="top">
                <DropdownMenuItem onClick={() => authClient.signOut().then(() => router.push("/"))}>
                  <LogOut className="size-4" /> Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
