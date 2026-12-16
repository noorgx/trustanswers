import { Body, Button, Container, Head, Heading, Hr, Html, Preview, Section, Text } from "@react-email/components";
import type { ReactElement } from "react";

const body = { backgroundColor: "#f6f7f9", fontFamily: "ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif" };
const card = { backgroundColor: "#ffffff", border: "1px solid #e5e7eb", borderRadius: 8, margin: "32px auto", padding: 32, maxWidth: 520 };
const button = { backgroundColor: "#18181b", borderRadius: 6, color: "#fff", fontSize: 14, padding: "10px 16px", textDecoration: "none" };
const muted = { color: "#6b7280", fontSize: 13 };

function Layout({ preview, title, children }: { preview: string; title: string; children: React.ReactNode }) {
  return (
    <Html>
      <Head />
      <Preview>{preview}</Preview>
      <Body style={body}>
        <Container style={card}>
          <Text style={{ fontWeight: 600, fontSize: 14, margin: 0 }}>TrustAnswers</Text>
          <Heading as="h2" style={{ fontSize: 20, margin: "16px 0" }}>
            {title}
          </Heading>
          {children}
          <Hr style={{ borderColor: "#e5e7eb", margin: "24px 0" }} />
          <Text style={muted}>Security questionnaires answered from your own policies.</Text>
        </Container>
      </Body>
    </Html>
  );
}

export const templates = {
  "magic-link": (d: { url: string }) => ({
    subject: "Your sign-in link",
    element: (
      <Layout preview="Sign in to TrustAnswers" title="Sign in">
        <Text>This link signs you in and expires in 15 minutes.</Text>
        <Section>
          <Button href={d.url} style={button}>
            Sign in
          </Button>
        </Section>
        <Text style={muted}>If you did not ask for it, ignore this email.</Text>
      </Layout>
    ),
  }),
  invitation: (d: { url: string; role: string; organization: string; inviter: string }) => ({
    subject: `${d.inviter} invited you to ${d.organization}`,
    element: (
      <Layout preview={`Join ${d.organization} on TrustAnswers`} title={`Join ${d.organization}`}>
        <Text>
          {d.inviter} invited you as {d.role}. The invitation is valid for 7 days.
        </Text>
        <Button href={d.url} style={button}>
          Accept invitation
        </Button>
      </Layout>
    ),
  }),
  "answers-ready": (d: { url: string; title: string; drafted: string; review: string }) => ({
    subject: `Draft answers ready: ${d.title}`,
    element: (
      <Layout preview={`${d.drafted} answers drafted`} title="Draft answers are ready">
        <Text>
          {d.title}: {d.drafted} answers drafted, {d.review} need a closer look before approval.
        </Text>
        <Button href={d.url} style={button}>
          Review answers
        </Button>
      </Layout>
    ),
  }),
  "payment-failed": (d: { url: string; organization: string }) => ({
    subject: `Payment failed for ${d.organization}`,
    element: (
      <Layout preview="Update your payment method" title="Your last payment failed">
        <Text>Stripe could not charge the card on file. AI answers pause after the retry period ends.</Text>
        <Button href={d.url} style={button}>
          Update payment method
        </Button>
      </Layout>
    ),
  }),
} satisfies Record<string, (d: never) => { subject: string; element: ReactElement }>;

export type TemplateName = keyof typeof templates;
