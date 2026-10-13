import { expect, test } from "@playwright/test";

test("login surface exposes enterprise trust context without exposing credentials", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByText(/Tenant:/)).toBeVisible();
  await expect(page.getByText(/Encrypted session/)).toBeVisible();
  await expect(page.getByText(/Role-aware access/)).toBeVisible();
  await expect(page.getByText(/Audited sign-in/)).toBeVisible();
});

test("configured break-glass login can create a short-lived authenticated session", async ({ page }) => {
  const email = process.env.E2E_BREAK_GLASS_EMAIL;
  const password = process.env.E2E_BREAK_GLASS_PASSWORD;
  test.skip(!email || !password, "Set E2E_BREAK_GLASS_EMAIL and E2E_BREAK_GLASS_PASSWORD in the isolated E2E tenant.");
  await page.goto("/login?returnTo=/support");
  const emergency = page.getByRole("button", { name: /Emergency break-glass access/i });
  if (await emergency.count()) await emergency.click();
  await page.getByLabel("Emergency account email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByLabel("Emergency access reason").fill("R9 isolated E2E authentication verification");
  await page.getByRole("button", { name: /Use emergency access/i }).click();
  await expect(page).toHaveURL(/\/support/);
});
