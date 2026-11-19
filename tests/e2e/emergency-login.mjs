import { expect, test } from "@playwright/test";

export async function signInWithDisposableEmergencyAccount(page) {
  const email = process.env.E2E_BREAK_GLASS_EMAIL;
  const password = process.env.E2E_BREAK_GLASS_PASSWORD;
  test.skip(!email || !password, "Set E2E_BREAK_GLASS_EMAIL and E2E_BREAK_GLASS_PASSWORD in the isolated E2E tenant.");

  await page.goto("/login?returnTo=/support");
  const emergency = page.getByRole("button", { name: "Emergency break-glass access" });
  if ((await emergency.getAttribute("aria-expanded")) === "false") await emergency.click();
  const form = page.locator("#emergency-access-panel");
  await form.getByLabel("Emergency account email").fill(email);
  await form.getByLabel("Password", { exact: true }).fill(password);
  await form.getByLabel("Emergency access reason").fill("Isolated E2E authentication verification");
  await form.getByRole("button", { name: "Use emergency access", exact: true }).click();
  await expect(page).toHaveURL((url) => url.pathname === "/support");
}
