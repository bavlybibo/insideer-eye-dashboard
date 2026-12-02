import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import {
  scopedShellContext,
  resolveEnvironmentScope,
  shellDeploymentMode,
} from "../../src/lib/scoped-shell-context.ts";
const scope = { tenantId: "real-tenant", organizationId: "real-org", environmentId: "env-development" };
const known = {
  ...scope,
  id: scope.environmentId,
  name: "Development",
  kind: "development",
  status: "active",
  slug: "development",
};
test("shell context uses the authenticated tenant, organization and environment", () => {
  const c = scopedShellContext(scope, [], "Actual tenant");
  assert.equal(c.tenant.id, scope.tenantId);
  assert.equal(c.tenant.name, "Actual tenant");
  assert.equal(c.organization.id, scope.organizationId);
  assert.equal(c.environment.id, scope.environmentId);
  assert.equal(c.environment.kind, "unknown");
  assert.equal(c.environment.name, scope.environmentId);
});
test("a reviewed matching environment supplies its actual name and kind", () => {
  assert.deepEqual(scopedShellContext(scope, [known]).environment, known);
});
for (const key of ["tenantId", "organizationId"])
  test("another " + key + " cannot supply display metadata or an environment switch", () => {
    const foreign = { ...known, [key]: "other", id: "env-other" };
    assert.equal(scopedShellContext(scope, [foreign]).environment.kind, "unknown");
    assert.equal(resolveEnvironmentScope(scope, foreign.id, [foreign]), null);
  });
test("explicit current environment header preserves the existing authorized scope", () =>
  assert.deepEqual(resolveEnvironmentScope(scope, scope.environmentId, []), scope));
test("unrecognized environment switch is denied", () =>
  assert.equal(resolveEnvironmentScope(scope, "arbitrary", []), null));
test("existing same-tenant catalog switching contract remains intact", () =>
  assert.equal(resolveEnvironmentScope(scope, "staging", [{ ...known, id: "staging" }]).environmentId, "staging"));
test("browser context and persistent preferences use authenticated IDs", () => {
  const source = fs.readFileSync(new URL("../../src/components/layout/app-shell.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /DEFAULT_CONTROL_PLANE_CONTEXT/);
  for (const key of ["tenantId", "organizationId", "environmentId"]) assert.ok(source.includes(key + ": user." + key));
  assert.ok(source.includes("tenant={shell.context.tenant}"));
});
test("configured providers do not create measured confidence or response-ready claims", () => {
  const shell = fs.readFileSync(new URL("../../src/services/shell.service.ts", import.meta.url), "utf8");
  const detail = fs.readFileSync(
    new URL("../../src/features/agents/components/agent-detail-workspace.tsx", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(shell, /confidence: \{ value: liveEndpointCore \? 100/);
  assert.doesNotMatch(detail, /signals are current and response-ready/);
  assert.ok(shell.includes('state: "unconfigured"'));
});

test("server environment mode is independent of production build/public display values", () => {
  for (const mode of ["development", "qualification", "staging", "production"])
    assert.equal(shellDeploymentMode(mode), mode);
  for (const mode of [undefined, "", "unsupported"]) assert.equal(shellDeploymentMode(mode), "unknown");
  const service = fs.readFileSync(new URL("../../src/services/shell.service.ts", import.meta.url), "utf8");
  assert.ok(service.includes("shellDeploymentMode(process.env.INSIDEER_ENVIRONMENT)"));
  assert.doesNotMatch(service, /process\.env\.NEXT_PUBLIC_APP_ENV/);
});
