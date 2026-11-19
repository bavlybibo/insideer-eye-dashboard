import { expect, test } from "@playwright/test";

import { signInWithDisposableEmergencyAccount } from "./emergency-login.mjs";

test("authenticated Support workspace renders queue and realtime connection truth", async ({ page }) => {
  await signInWithDisposableEmergencyAccount(page);
  await expect(page.getByText(/Support/i).first()).toBeVisible();
  await expect(page.getByText(/Realtime (?:live|connecting|reconnecting|paused)/i).first()).toBeVisible();
});

test("Support API remains environment-scoped for authenticated browser session", async ({ page }) => {
  await signInWithDisposableEmergencyAccount(page);
  const response = await page.request.get("/api/support?limit=1");
  expect(response.ok()).toBeTruthy();
  const envelope = await response.json();
  expect(envelope.meta.scope).toEqual(expect.objectContaining({
    tenantId: expect.any(String),
    organizationId: expect.any(String),
    environmentId: expect.any(String),
  }));
  if (process.env.E2E_EXPECTED_SCOPE_JSON) {
    expect(envelope.meta.scope).toEqual(expect.objectContaining(JSON.parse(process.env.E2E_EXPECTED_SCOPE_JSON)));
  }
  expect(Array.isArray(envelope.data.items)).toBe(true);
});
