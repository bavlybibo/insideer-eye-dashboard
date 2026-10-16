import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

test("A2D3.2 P1 provides canonical elastic workspace variants", () => {
  const component = read("src/components/layout/elastic-workspace.tsx");
  const styles = read("src/styles/design-system.css");

  assert.match(component, /"queue-primary-context"/);
  assert.match(component, /"table-detail"/);
  assert.match(component, /"investigation"/);
  assert.match(styles, /\[data-elastic-workspace="queue-primary-context"\]/);
  assert.match(styles, /\[data-elastic-workspace="table-detail"\]/);
  assert.match(styles, /\[data-elastic-workspace="investigation"\]/);
  assert.match(styles, /@media \(max-width: 1365px\)/);
  assert.match(styles, /@media \(max-width: 1180px\)/);
});

test("A2D3.2 P1 operational surfaces use the shared layouts", () => {
  for (const path of [
    "src/features/support/support-workspace.tsx",
    "src/features/soc/detection-rules-panel.tsx",
    "src/features/soc/exposure-remediation-panel.tsx",
    "src/features/soc/hunt-query-studio.tsx",
    "src/features/soc/soc-entity-graph-workspace.tsx",
    "src/components/operational/endpoint-control-workspace.tsx",
    "src/features/users/components/team-roster-workspace.tsx",
  ]) {
    assert.match(read(path), /ElasticWorkspace/);
  }
});

test("A2D3.2 P1 bounds graph and roster rendering", () => {
  const graphRail = read("src/features/soc/entity-graph-context-rail.tsx");
  const team = read("src/features/users/components/team-roster-workspace.tsx");

  assert.match(graphRail, /const pageSize = 12/);
  assert.match(graphRail, /relations\.slice\(0, relationLimit\)/);
  assert.match(graphRail, /Show \{Math\.min\(pageSize/);
  assert.match(team, /const pageSize = 18/);
  assert.match(team, /filtered\.slice\(\(page - 1\) \* pageSize, page \* pageSize\)/);
});

test("A2D3.2 P1 employee companion remains employee-scoped", () => {
  const catchAll = read("src/app/(platform)/[...slug]/page.tsx");
  const nextConfig = read("next.config.ts");
  const registry = read("src/config/workspace-registry.ts");
  const rbac = read("src/config/rbac.ts");

  for (const route of [
    "/employee",
    "/my-device",
    "/my-notifications",
    "/my-support",
    "/privacy-access",
    "/my-settings",
  ]) {
    assert.match(registry, new RegExp(route.replace("/", "\\/")));
  }
  assert.match(catchAll, /requirePagePermission\("employee\.portal"\)/);
  assert.match(catchAll, /user\.role !== "employee"/);
  assert.match(catchAll, /getSupportForUser/);
  assert.match(rbac, /employee: "\/employee"/);
  assert.doesNotMatch(nextConfig, /source: "\/my-device"/);
});

test("A2D3.2 P1 preserves canonical CSS and accessibility contracts", () => {
  const globals = read("src/app/globals.css");
  const styles = read("src/styles/design-system.css");

  assert.doesNotMatch(globals, /p1-product-surfaces/);
  assert.match(styles, /\.team-roster-row:focus-visible/);
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(styles, /\.dark select/);
  assert.match(styles, /\.ie-overlay-panel/);
  assert.match(styles, /\.security-sidebar \{\s*overflow: hidden;\s*color: var\(--sidebar-foreground\)/);
  assert.match(styles, /\.security-sidebar \.sidebar-nav-item \{\s*color: color-mix\(in srgb, var\(--sidebar-foreground\) 78%/);
  assert.doesNotMatch(styles, /!important/i);
});

test("endpoint identity observation timestamps are present in the canonical schema", () => {
  const migration = read("database/migrations/046_endpoint_identity_observation_timestamps.sql");
  const repository = read("src/repositories/identity-link.repository.ts");

  assert.match(repository, /first_observed_at/);
  assert.match(repository, /last_observed_at/);
  assert.match(migration, /add column if not exists first_observed_at timestamptz/);
  assert.match(migration, /add column if not exists last_observed_at timestamptz/);
});

test("employee support lookup uses a typed IAM identity predicate", () => {
  const supportQuery = read("src/services/support-query.service.ts");

  assert.match(supportQuery, /where iam_user_id=\$\{iamUserId\}/);
  assert.doesNotMatch(supportQuery, /\$\{iamUserId \|\| null\} is not null/);
});

test("production CSP propagates its nonce through the theme bootstrap", () => {
  const proxy = read("src/proxy.ts");
  const layout = read("src/app/layout.tsx");
  const providers = read("src/components/providers/app-providers.tsx");
  const theme = read("src/components/providers/theme-provider.tsx");

  assert.match(proxy, /style-src-attr 'unsafe-inline'/);
  assert.match(layout, /headers\(\)/);
  assert.match(layout, /<AppProviders nonce=\{nonce\}>/);
  assert.match(providers, /<ThemeProvider nonce=\{nonce\}>/);
  assert.match(theme, /nonce=\{nonce\}/);
});
