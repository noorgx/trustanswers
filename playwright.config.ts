import { defineConfig } from "@playwright/test";

// The journey runs against a production build on :3100 and a worker, both with the fake models
// (no GPU in CI) and their own database, so local app data is never touched.
const env = {
  DATABASE_URL: process.env.E2E_DATABASE_URL ?? "postgresql://app:app_local_only@127.0.0.1:54460/trustanswers_e2e",
  APP_URL: "http://localhost:3100",
  BETTER_AUTH_URL: "http://localhost:3100",
  BETTER_AUTH_SECRET: "e2e_only_secret_0123456789abcdef",
  AI_PROVIDER: "fake",
  STRIPE_API_BASE: process.env.STRIPE_API_BASE ?? "http://127.0.0.1:12112",
  SMTP_PORT: process.env.SMTP_PORT ?? "1026",
  METRICS_PORT: "9465",
};

export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  timeout: 90_000,
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: "http://localhost:3100", viewport: { width: 1440, height: 900 }, trace: "retain-on-failure" },
  webServer: [
    { command: "npx next start -p 3100", url: "http://localhost:3100/api/health", env, reuseExistingServer: false, timeout: 60_000 },
    { command: "npx tsx src/worker.ts", env, reuseExistingServer: false, wait: { stdout: /worker running/ }, timeout: 60_000 },
  ],
});
