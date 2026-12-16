import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  test: {
    include: ["tests/unit/**/*.test.ts", "tests/integration/**/*.test.ts"],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
    env: {
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgresql://app:app_local_only@127.0.0.1:54460/trustanswers_test",
      STRIPE_API_BASE: process.env.STRIPE_API_BASE ?? "http://127.0.0.1:12112",
      SMTP_PORT: process.env.SMTP_PORT ?? "1026",
    },
  },
});
