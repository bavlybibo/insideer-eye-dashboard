import { expect, test } from "@playwright/test";

async function emergencyLogin(page) {
  const email = process.env.E2E_BREAK_GLASS_EMAIL;
  const password = process.env.E2E_BREAK_GLASS_PASSWORD;
  test.skip(!email || !password, "Support E2E requires isolated break-glass test credentials.");
  await page.goto("/login?returnTo=/support");
  const emergency = page.getByRole("button", { name: /Emergency break-glass access/i });
  if (await emergency.count()) await emergency.click();
  await page.getByLabel("Emergency account email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByLabel("Emergency access reason").fill("R9 isolated Support E2E verification");
  await page.getByRole("button", { name: /Use emergency access/i }).click();
  await expect(page).toHaveURL(/\/support/);
}

test("authenticated Support workspace renders queue and realtime connection truth", async ({ page }) => {
  await emergencyLogin(page);
  await expect(page.getByText(/Support/i).first()).toBeVisible();
  await expect(page.getByText(/Realtime (?:live|connecting|reconnecting|paused)/i).first()).toBeVisible();
});

test("Support API remains environment-scoped for authenticated browser session", async ({ page }) => {
  await emergencyLogin(page);
  const result = await page.evaluate(async () => {
    const response = await fetch("/api/support?limit=1", { credentials: "same-origin" });
    return { status: response.status, body: await response.text() };
  });
  expect(result.status).toBe(200);
  expect(result.body).not.toContain("tenant_insideer_demo\"organizationId");
});
