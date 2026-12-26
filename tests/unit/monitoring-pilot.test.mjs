import assert from "node:assert/strict";
import test from "node:test";
import { validateEnvironmentBoundary } from "../../deployment/environment-contract.mjs";
import { allowedPilotRequest, approvedWindowsHost, restrictToServiceHealth } from "../../src/lib/agents/monitoring-pilot.ts";

test("one IT-approved leaf per Windows name, with at most ten distinct bindings", () => {
  const hash = "a".repeat(64);
  const roster = Array.from({ length: 10 }, (_, i) => "PC-" + i + "=" + String(i).repeat(64)).join(",");
  assert.equal(approvedWindowsHost(roster, "9".repeat(64)), "pc-9");
  assert.equal(approvedWindowsHost(roster + ",extra=" + hash, hash), null);
  assert.equal(approvedWindowsHost("PC=" + hash + ",pc=" + "b".repeat(64), hash), null);
  assert.equal(approvedWindowsHost("PC=" + hash + ",another=" + hash, hash), null);
  assert.equal(approvedWindowsHost("PC=" + hash, "b".repeat(64)), null);
  assert.equal(approvedWindowsHost("", hash), null);
  assert.equal(approvedWindowsHost("PC=" + hash + ",bad", hash), null);
});

test("pilot allows onboarding, health and policy read only on endpoint routes", () => {
  for (const action of ["enroll", "heartbeat", "events/batch"]) {
    assert.equal(allowedPilotRequest("POST", "/api/agent/v1/" + action), true);
  }
  assert.equal(allowedPilotRequest("GET", "/api/agent/v1/policy"), true);
  for (const action of ["commands", "commands/wait", "commands/one/ack", "support/sessions", "policy/replace"]) {
    for (const method of ["GET","POST"]) assert.equal(allowedPilotRequest(method, "/api/agent/v1/" + action), false);
  }
  assert.equal(allowedPilotRequest("POST", "/api/agents/enrollments"), true);
  for (const route of ["/api/agents/a/commands","/api/admin/policies","/api/internal/behavior-intelligence/run","/api/endpoint-control","/api/agents/enrollments/one/actions/extra"]) {
    assert.equal(allowedPilotRequest("POST", route), false);
  }
  assert.equal(allowedPilotRequest("DELETE", "/api/agents/enrollments"), false);
});

test("provider administrator bootstrap secret stays out of the console", () => {
  const env = { NODE_ENV: "production", NEXT_PUBLIC_APP_ENV: "production", INSIDEER_ENVIRONMENT: "production", DATABASE_PROVIDER_ADMIN_PASSWORD: "fixture-only" };
  assert.deepEqual(validateEnvironmentBoundary(env, { strict: true, migrationOnly: true }), []);
  assert.ok(validateEnvironmentBoundary(env, { strict: true, migrationOnly: false }).some((message) => message.includes("DATABASE_PROVIDER_ADMIN_PASSWORD")));
});

test("previous capabilities cannot widen monitoring-only policy", () => {
  const policy = {
    capabilities: { health: true, processActivity: true, safeCommands: true, sessionPresence: true },
    privacy: { collectClipboardMetadata: true, collectForegroundApplicationName: true, hashFilePaths: true },
    sensitiveDataGuard: { enabled: true },
    deviceControls: { observeUnknownUsbStorage: true },
    dashboardControls: { allowCollectForensicPackage: true, allowIsolateProgramNetwork: true, requireReason: true },
  };
  restrictToServiceHealth(policy);
  assert.deepEqual(policy.capabilities, { health: true, processActivity: false, safeCommands: false, sessionPresence: false });
  assert.deepEqual(policy.privacy, { collectClipboardMetadata: false, collectForegroundApplicationName: false, hashFilePaths: true });
  assert.deepEqual(policy.dashboardControls, { allowCollectForensicPackage: false, allowIsolateProgramNetwork: false, requireReason: true });
  assert.equal(policy.sensitiveDataGuard.enabled, false);
  assert.equal(policy.deviceControls.observeUnknownUsbStorage, false);
  policy.capabilities.health = false;
  restrictToServiceHealth(policy);
  assert.equal(policy.capabilities.health, false);
});
