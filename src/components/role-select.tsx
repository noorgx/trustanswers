"use client";
import { useTransition } from "react";
import { toast } from "sonner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Role } from "@/lib/permissions";
import { updateRoleAction } from "@/server/actions";

export const ROLE_LABELS: Record<string, string> = { owner: "Owner", admin: "Admin", reviewer: "Reviewer", member: "Member", viewer: "Viewer" };

export function RoleSelect({ memberId, role, disabled }: { memberId: string; role: string; disabled?: boolean }) {
  const [pending, start] = useTransition();
  return (
    <Select
      value={role}
      disabled={disabled || pending}
      onValueChange={(v) =>
        start(async () => {
          const res = await updateRoleAction(memberId, v as Role);
          if (res.error) toast.error(res.error);
          else toast.success("Role updated");
        })
      }
    >
      <SelectTrigger size="sm" className="w-32" aria-label="Role">
        <SelectValue>{(v: string) => ROLE_LABELS[v] ?? v}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {["admin", "reviewer", "member", "viewer"].map((r) => (
          <SelectItem key={r} value={r}>{ROLE_LABELS[r]}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
