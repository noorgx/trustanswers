import { expect, type Page, test } from "@playwright/test";

const MAILPIT = process.env.MAILPIT_URL ?? "http://localhost:8026";
const PASSWORD = "e2e_password_only_1";
const stamp = Date.now().toString(36);
const owner = `owner-${stamp}@e2e.test`;
const reviewer = `reviewer-${stamp}@e2e.test`;

async function signUp(page: Page, name: string, email: string) {
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
}

test("sign up, onboard, draft, approve, export, invite, upgrade", async ({ page, browser }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start free" }).first().click();
  await signUp(page, "Owner Person", owner);
  await page.getByLabel("Company name").fill("E2E Ledger");
  await page.getByRole("button", { name: "Continue" }).click();

  await page.getByRole("button", { name: "Load sample policies" }).click();
  await expect(page.getByText("8 documents added")).toBeVisible({ timeout: 20_000 });
  await page.goto("/app/knowledge");
  await expect(async () => {
    await page.reload();
    await expect(page.getByText("Processing")).toHaveCount(0);
  }).toPass({ timeout: 30_000 });

  await page.goto("/onboarding?step=questionnaire");
  await page.getByRole("button", { name: "Answer the sample questionnaire" }).click();
  await page.waitForURL(/\/app\/questionnaires\/[\w-]+$/);
  await expect(page.getByText("Drafting").locator("..").getByText("0", { exact: true })).toBeVisible({ timeout: 45_000 });

  // Approve the first drafted answer and check the export carries it.
  await page.getByRole("tab", { name: /Drafted/ }).click();
  const first = page.locator("[data-slot=card]").first();
  await first.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByRole("tab", { name: /Approved\s*1/ })).toBeVisible();
  const csv = await page.request.get(`${page.url().replace("/app/questionnaires/", "/api/questionnaires/")}/export`);
  expect(csv.status()).toBe(200);
  expect((await csv.text()).split("\n").filter((l) => /","Security|","[A-Z]/.test(l)).length).toBeGreaterThan(0);

  // Invite a reviewer; they accept from the email link.
  await page.goto("/app/team");
  await page.getByLabel("Email").fill(reviewer);
  await page.locator("select#role").selectOption("reviewer");
  await page.getByRole("button", { name: "Send invitation" }).click();
  await expect(page.getByText(reviewer)).toBeVisible();
  const list = await (await fetch(`${MAILPIT}/api/v1/search?query=to:${encodeURIComponent(reviewer)}`)).json();
  const msg = await (await fetch(`${MAILPIT}/api/v1/message/${list.messages[0].ID}`)).json();
  const link = msg.Text.match(/http:\/\/localhost:3100\/invite\/[\w-]+/)[0];
  const ctx = await browser.newContext();
  const rp = await ctx.newPage();
  await rp.goto(link);
  await signUp(rp, "Reviewer Person", reviewer);
  await rp.getByRole("button", { name: "Accept invitation" }).click();
  await rp.waitForURL(/\/app$/);
  await expect(rp.getByText("E2E Ledger")).toBeVisible();
  await ctx.close();

  // Upgrade through Checkout; the plan turns active when the webhook lands.
  await page.goto("/app/billing");
  await page.getByRole("button", { name: "Upgrade to Team" }).click();
  await page.getByRole("button", { name: /Pay with test card/ }).click();
  await page.waitForURL(/\/app\/billing/);
  await expect(async () => {
    await page.reload();
    await expect(page.getByText("Active")).toBeVisible();
  }).toPass({ timeout: 20_000 });
  await expect(page.getByText("$40.00 a month")).toBeVisible();
});

test("signed-out visitors are sent to sign in and the export API answers 401", async ({ page }) => {
  await page.goto("/app/billing");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fapp%2Fbilling/);
  const res = await page.request.get("/api/questionnaires/00000000-0000-0000-0000-000000000000/export");
  expect(res.status()).toBe(401);
});
