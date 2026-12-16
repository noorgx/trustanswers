import { ArrowRight, Check, FileCheck2, FileUp, ListChecks, Quote, Scale, Users } from "lucide-react";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { OVERAGE_USD_PER_ANSWER, PLANS } from "@/server/billing/plans";

const steps = [
  { icon: FileUp, title: "Upload your policies", body: "Markdown or text: security program, access control, incident response, SOC 2 summary." },
  { icon: ListChecks, title: "Import the questionnaire", body: "Paste questions or upload the customer's CSV. Up to 500 questions per questionnaire." },
  { icon: FileCheck2, title: "Review and export", body: "Each draft cites the policy passage it came from. Approve, edit, export CSV." },
];

const features = [
  { icon: Quote, title: "Every answer cites its source", body: "Quotes are checked word for word against your documents. An answer with a made-up quote goes to review, never to export." },
  { icon: Scale, title: "Confidence you can sort by", body: "Low-confidence and uncovered questions come first, so reviewers spend time where it matters." },
  { icon: Users, title: "Roles for the whole team", body: "Owners, admins, reviewers, members and viewers. Only reviewers and admins approve answers." },
  { icon: FileCheck2, title: "Approved answers get reused", body: "The same question next quarter is filled from the approved library: no model call, no charge." },
];

const faqs = [
  { q: "Which documents work best?", a: "Policies written as statements of fact: what you do, how often, with which tools. The sample pack in onboarding shows the shape." },
  { q: "What happens when a question is not covered?", a: "The draft says so and goes to the review queue with zero confidence. It never invents an answer." },
  { q: "Is our data used to train models?", a: "No. Documents are used only to draft your answers, never to train models. Locally, drafting runs on a self-hosted model." },
  { q: "How are seats counted?", a: "One seat per member of the organization. Adding or removing someone updates the subscription, prorated by Stripe." },
];

export default function Landing() {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-20 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-6">
          <Logo />
          <nav className="hidden items-center gap-6 text-sm text-muted-foreground md:flex">
            <a href="#how" className="hover:text-foreground">How it works</a>
            <a href="#pricing" className="hover:text-foreground">Pricing</a>
            <a href="#faq" className="hover:text-foreground">FAQ</a>
          </nav>
          <div className="flex items-center gap-2">
            <Button variant="ghost" render={<Link href="/sign-in" />} nativeButton={false}>Sign in</Button>
            <Button render={<Link href="/sign-up" />} nativeButton={false}>Start free</Button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-6 py-20 lg:grid-cols-2">
          <div>
            <Badge variant="secondary" className="mb-5">For B2B SaaS security and sales teams</Badge>
            <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
              Answer security questionnaires from your own policies
            </h1>
            <p className="mt-5 max-w-xl text-lg text-muted-foreground">
              Upload your policies once. Each question gets a draft answer with the exact passage it came from. Your team reviews, approves and exports.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button size="lg" render={<Link href="/sign-up" />} nativeButton={false}>
                Start free <ArrowRight className="size-4" />
              </Button>
              <Button size="lg" variant="outline" render={<a href="#how" />} nativeButton={false}>See how it works</Button>
            </div>
            <p className="mt-4 text-sm text-muted-foreground">Free plan: 2 seats, 25 AI answers a month. No card needed.</p>
          </div>
          <Card className="shadow-sm">
            <CardHeader>
              <CardDescription>Acme Bank: Vendor security review 2027</CardDescription>
              <CardTitle className="text-base">Is customer data encrypted at rest? Which algorithm?</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <p>Yes. Customer data at rest is encrypted with AES-256, using AWS KMS customer managed keys rotated every year.</p>
              <div className="rounded-md border bg-muted/40 p-3">
                <div className="mb-1 text-xs font-medium text-muted-foreground">Encryption and Data Protection Standard</div>
                <p className="italic">&ldquo;Customer data at rest is encrypted with AES-256.&rdquo;</p>
              </div>
            </CardContent>
            <CardFooter className="justify-between">
              <Badge variant="outline" className="border-emerald-300 text-emerald-700">Confidence 0.95</Badge>
              <Button size="sm"><Check className="size-4" /> Approve</Button>
            </CardFooter>
          </Card>
        </section>

        <section id="how" className="border-y bg-muted/30">
          <div className="mx-auto max-w-6xl px-6 py-16">
            <h2 className="text-2xl font-semibold tracking-tight">How it works</h2>
            <div className="mt-8 grid gap-6 md:grid-cols-3">
              {steps.map((s, i) => (
                <div key={s.title} className="rounded-lg border bg-background p-6">
                  <div className="mb-4 flex items-center gap-3">
                    <span className="flex size-8 items-center justify-center rounded-md bg-primary/10 text-primary"><s.icon className="size-4" /></span>
                    <span className="text-sm text-muted-foreground">Step {i + 1}</span>
                  </div>
                  <h3 className="font-medium">{s.title}</h3>
                  <p className="mt-2 text-sm text-muted-foreground">{s.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-6 py-16">
          <div className="grid gap-x-10 gap-y-8 md:grid-cols-2">
            {features.map((f) => (
              <div key={f.title} className="flex gap-4">
                <f.icon className="mt-1 size-5 shrink-0 text-primary" />
                <div>
                  <h3 className="font-medium">{f.title}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{f.body}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section id="pricing" className="border-y bg-muted/30">
          <div className="mx-auto max-w-6xl px-6 py-16">
            <h2 className="text-2xl font-semibold tracking-tight">Pricing</h2>
            <p className="mt-2 text-muted-foreground">Per seat, per month. Extra AI answers on paid plans: ${OVERAGE_USD_PER_ANSWER.toFixed(2)} each.</p>
            <div className="mt-8 grid gap-6 md:grid-cols-3">
              {(["free", "team", "business"] as const).map((key) => {
                const p = PLANS[key];
                const extras = {
                  free: ["Up to 2 seats", "Approved answer library", "CSV export"],
                  team: [`Up to ${p.maxSeats} seats`, "Roles and review workflow", "Overage billed per answer"],
                  business: [`Up to ${p.maxSeats} seats`, "SAML SSO and SCIM (roadmap)", "99.9% uptime SLA"],
                }[key];
                return (
                  <Card key={key} className={key === "team" ? "border-primary shadow-sm" : ""}>
                    <CardHeader>
                      <CardTitle className="flex items-center justify-between">
                        {p.name} {key === "team" && <Badge>Most teams</Badge>}
                      </CardTitle>
                      <div className="mt-2 text-3xl font-semibold">
                        ${p.seatPriceUsd}<span className="text-sm font-normal text-muted-foreground"> / seat / month</span>
                      </div>
                    </CardHeader>
                    <CardContent>
                      <ul className="space-y-2 text-sm">
                        <li className="flex gap-2"><Check className="size-4 text-primary" />{p.answersPerSeat} AI answers per seat a month</li>
                        {extras.map((x) => (
                          <li key={x} className="flex gap-2"><Check className="size-4 text-primary" />{x}</li>
                        ))}
                      </ul>
                    </CardContent>
                    <CardFooter>
                      <Button className="w-full" variant={key === "team" ? "default" : "outline"} render={<Link href="/sign-up" />} nativeButton={false}>
                        {key === "free" ? "Start free" : `Start with ${p.name}`}
                      </Button>
                    </CardFooter>
                  </Card>
                );
              })}
            </div>
          </div>
        </section>

        <section id="faq" className="mx-auto max-w-3xl px-6 py-16">
          <h2 className="text-2xl font-semibold tracking-tight">FAQ</h2>
          <dl className="mt-6 divide-y">
            {faqs.map((f) => (
              <div key={f.q} className="py-5">
                <dt className="font-medium">{f.q}</dt>
                <dd className="mt-2 text-sm text-muted-foreground">{f.a}</dd>
              </div>
            ))}
          </dl>
        </section>
      </main>

      <footer className="border-t">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-8 text-sm text-muted-foreground">
          <Logo />
          <span>Showcase project. Sample company and data are fictional.</span>
        </div>
      </footer>
    </div>
  );
}
