"use client";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/server/actions";

// Runs a server action from a button and shows its error as a toast.
export function ActionButton({
  action,
  children,
  success,
  ...props
}: Omit<React.ComponentProps<typeof Button>, "onClick" | "action"> & { action: () => Promise<ActionResult | void>; success?: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      {...props}
      disabled={pending || props.disabled}
      onClick={() =>
        start(async () => {
          const res = await action();
          if (res?.error) toast.error(res.error);
          else if (success) toast.success(success);
        })
      }
    >
      {children}
    </Button>
  );
}
