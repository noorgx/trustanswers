"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldGroup, FieldLabel, FieldSeparator } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";

export function AuthForm({ mode }: { mode: "sign-in" | "sign-up" }) {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next") ?? "/app";
  const [busy, setBusy] = useState(false);
  const [linkSent, setLinkSent] = useState(false);

  async function onSubmit(form: FormData) {
    setBusy(true);
    const email = String(form.get("email"));
    const password = String(form.get("password"));
    const res =
      mode === "sign-up"
        ? await authClient.signUp.email({ email, password, name: String(form.get("name")) })
        : await authClient.signIn.email({ email, password });
    setBusy(false);
    if (res.error) {
      toast.error(res.error.message ?? "Could not sign in.");
      return;
    }
    router.push(mode === "sign-up" ? (params.get("next") ?? "/onboarding") : next);
    router.refresh();
  }

  async function magicLink(form: FormData) {
    const email = String(form.get("email") ?? "");
    if (!email) {
      toast.error("Enter your email first.");
      return;
    }
    setBusy(true);
    const res = await authClient.signIn.magicLink({ email, callbackURL: next });
    setBusy(false);
    if (res.error) {
      toast.error(res.error.message ?? "Could not send the link.");
      return;
    }
    setLinkSent(true);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{mode === "sign-up" ? "Create your account" : "Sign in"}</CardTitle>
        <CardDescription>
          {mode === "sign-up" ? "Free plan: 2 seats and 25 AI answers a month." : "Welcome back."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {linkSent ? (
          <p className="text-sm">Check your inbox: the sign-in link expires in 15 minutes.</p>
        ) : (
          <form action={onSubmit}>
            <FieldGroup>
              {mode === "sign-up" && (
                <Field>
                  <FieldLabel htmlFor="name">Name</FieldLabel>
                  <Input id="name" name="name" required autoComplete="name" />
                </Field>
              )}
              <Field>
                <FieldLabel htmlFor="email">Work email</FieldLabel>
                <Input id="email" name="email" type="email" required autoComplete="email" />
              </Field>
              <Field>
                <FieldLabel htmlFor="password">Password</FieldLabel>
                <Input id="password" name="password" type="password" required minLength={10} autoComplete={mode === "sign-up" ? "new-password" : "current-password"} />
              </Field>
              <Button type="submit" disabled={busy} className="w-full">
                {mode === "sign-up" ? "Create account" : "Sign in"}
              </Button>
              {mode === "sign-in" && (
                <>
                  <FieldSeparator>or</FieldSeparator>
                  <Button type="submit" variant="outline" className="w-full" disabled={busy} formAction={magicLink} formNoValidate>
                    Email me a sign-in link
                  </Button>
                </>
              )}
              <p className="text-center text-sm text-muted-foreground">
                {mode === "sign-up" ? (
                  <>Have an account? <Link href={`/sign-in?next=${encodeURIComponent(next)}`} className="underline">Sign in</Link></>
                ) : (
                  <>New here? <Link href={`/sign-up?next=${encodeURIComponent(next)}`} className="underline">Create an account</Link></>
                )}
              </p>
            </FieldGroup>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
