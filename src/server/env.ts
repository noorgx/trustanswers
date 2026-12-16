import { z } from "zod";

// Every setting the server reads, checked once. Local defaults point at compose.yaml.
const schema = z.object({
  DATABASE_URL: z.string().default("postgresql://app:app_local_only@127.0.0.1:54460/trustanswers"),
  APP_URL: z.string().default("http://localhost:3000"),

  STRIPE_SECRET_KEY: z.string().default("sk_test_local_only"),
  STRIPE_WEBHOOK_SECRET: z.string().default("whsec_local_only"),
  // Unset in production: the SDK talks to api.stripe.com. Locally: the Billing simulator.
  STRIPE_API_BASE: z.string().optional(),

  // fake: deterministic stand-ins for CI and e2e (src/server/ai/fake.ts).
  AI_PROVIDER: z.enum(["ollama", "anthropic", "fake"]).default("ollama"),
  AI_MODEL: z.string().optional(),
  OLLAMA_BASE_URL: z.string().default("http://127.0.0.1:11436/v1"),
  EMBEDDING_BASE_URL: z.string().optional(),
  EMBEDDING_MODEL: z.string().default("qwen3-embedding:0.6b"),

  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().default("TrustAnswers <hello@trustanswers.test>"),
  SMTP_HOST: z.string().default("127.0.0.1"),
  SMTP_PORT: z.coerce.number().default(1026),

  POSTHOG_KEY: z.string().optional(),
  POSTHOG_HOST: z.string().default("https://us.i.posthog.com"),
});

export const env = schema.parse(process.env);
