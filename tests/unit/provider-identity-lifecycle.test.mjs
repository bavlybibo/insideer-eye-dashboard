import assert from "node:assert/strict";
import test from "node:test";

import { evaluateProviderCredentialLifecycle, providerScopeAllows } from "../../src/services/remediation/provider-identity-core.ts";

const now = Date.parse("2026-09-15T17:00:00Z");

test("provider credential lifecycle distinguishes active, grace, revoked and expired", () => {
  assert.deepEqual(evaluateProviderCredentialLifecycle({ expiresAt: "2026-10-01T00:00:00Z" }, now), { ok: true, phase: "active" });
  assert.deepEqual(evaluateProviderCredentialLifecycle({ expiresAt: "2026-10-01T00:00:00Z", rotatedAt: "2026-09-15T16:59:00Z", graceUntil: "2026-09-15T17:01:00Z" }, now), { ok: true, phase: "rotation_grace" });
  assert.equal(evaluateProviderCredentialLifecycle({ expiresAt: "2026-10-01T00:00:00Z", rotatedAt: "2026-09-15T16:00:00Z", graceUntil: "2026-09-15T16:30:00Z" }, now).reason, "rotation_grace_expired");
  assert.equal(evaluateProviderCredentialLifecycle({ expiresAt: "2026-10-01T00:00:00Z", revokedAt: "2026-09-15T16:00:00Z" }, now).reason, "revoked");
  assert.equal(evaluateProviderCredentialLifecycle({ expiresAt: "2026-09-15T16:59:59Z" }, now).reason, "expired");
});

test("provider scope and capability are jointly enforced", () => {
  const identity = { tenantId: "t1", organizationId: "o1", environmentId: "prod", capabilities: ["patch"] };
  assert.equal(providerScopeAllows(identity, { tenantId: "t1", organizationId: "o1", environmentId: "prod" }, "patch"), true);
  assert.equal(providerScopeAllows(identity, { tenantId: "t2", organizationId: "o1", environmentId: "prod" }, "patch"), false);
  assert.equal(providerScopeAllows(identity, { tenantId: "t1", organizationId: "o2", environmentId: "prod" }, "patch"), false);
  assert.equal(providerScopeAllows(identity, { tenantId: "t1", organizationId: "o1", environmentId: "dev" }, "patch"), false);
  assert.equal(providerScopeAllows(identity, { tenantId: "t1", organizationId: "o1", environmentId: "prod" }, "privilege"), false);
});
