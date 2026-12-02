import { expect, test } from "@playwright/test";

test("unauthenticated Support and admin APIs fail closed", async ({ request }) => {
  for (const path of ["/api/support?limit=1", "/api/admin/overview"]) {
    const response = await request.get(path, { failOnStatusCode: false });
    expect(response.headers()["content-type"]).toContain("application/json");
    expect([401, 403]).toContain(response.status());
  }
});

test("anonymous access-request decisions fail closed", async ({ request, baseURL }) => {
  const response = await request.post("/api/admin/access-requests/defense-fixture", {
    headers: { origin: new URL(baseURL).origin },
    data: { action: "approve" },
    failOnStatusCode: false,
  });
  expect(response.headers()["content-type"]).toContain("application/json");
  expect(response.status()).toBe(401);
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
