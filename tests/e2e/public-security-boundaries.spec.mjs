import { expect, test } from "@playwright/test";

test("unauthenticated Support and admin APIs fail closed", async ({ request }) => {
  for (const path of ["/api/support?limit=1", "/api/admin/access-requests"]) {
    const response = await request.get(path, { failOnStatusCode: false });
    expect([401, 403]).toContain(response.status());
  }
});

test("unauthenticated platform navigation redirects to login", async ({ page }) => {
  await page.goto("/support");
  await expect(page).toHaveURL(/\/login(?:\?|$)/);
});

test("login returnTo rejects protocol-relative open redirect input", async ({ page }) => {
  await page.goto("/login?returnTo=%2F%2Fevil.example");
  await expect(page).toHaveURL(/\/login/);
  const links = await page.locator("a").evaluateAll((nodes) => nodes.map((node) => node.href));
  expect(links.every((href) => !href.startsWith("https://evil.example") && !href.startsWith("http://evil.example"))).toBeTruthy();
});
