"use client";
import { useActionState, useEffect, useRef } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/server/actions";

// A <form> bound to a server action with useActionState; shows the returned error inline.
export function ActionForm({
  action,
  submit,
  children,
  className,
  resetOnSuccess = false,
}: {
  action: (prev: ActionResult, form: FormData) => Promise<ActionResult>;
  submit: string;
  children: React.ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (resetOnSuccess && state.ok) ref.current?.reset();
  }, [state, resetOnSuccess]);
  return (
    <form ref={ref} action={formAction} className={className}>
      <div className="flex flex-col gap-4">
        {children}
        {state.error && (
          <Alert variant="destructive">
            <AlertDescription>{state.error}</AlertDescription>
          </Alert>
        )}
        <div>
          <Button type="submit" disabled={pending}>
            {pending ? "Working..." : submit}
          </Button>
        </div>
      </div>
    </form>
  );
}
