import { expect, test } from "@playwright/test";

import { signInWithDisposableEmergencyAccount } from "./emergency-login.mjs";

test("login surface exposes organization context without displaying a credential form", async ({ page }) => {
  await page.goto("/login");
  const signIn = page.getByRole("region", { name: "Welcome back" });
  await expect(signIn.getByText("Organization workspace", { exact: true })).toBeVisible();
  await expect(signIn.getByText(/Encrypted session/)).toBeVisible();
  await expect(signIn.getByText(/Role-aware access/)).toBeVisible();
  await expect(signIn.getByText(/Audited sign-in/)).toBeVisible();
  await expect(signIn.locator('input[type="password"]')).toHaveCount(0);
});

test("configured break-glass login can create a short-lived authenticated session", async ({ page }) => {
  await signInWithDisposableEmergencyAccount(page);
});
