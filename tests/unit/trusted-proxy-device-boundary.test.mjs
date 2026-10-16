import assert from "node:assert/strict";
import test from "node:test";

import { trustedProxyBoundarySatisfied } from "../../src/lib/security/trusted-proxy-core.ts";
import { evaluateDeviceCredential, extractTrustedMtlsPeer } from "../../src/lib/agents/device-identity-core.ts";

const secret = "p".repeat(48);
const fingerprint = "a".repeat(64);
const now = Date.parse("2026-09-15T17:00:00Z");
const credential = {
  id: "cred-1",
  agentId: "agent-1",
  deviceId: "device-1",
  tenantId: "tenant-a",
  organizationId: "org-a",
  environmentId: "prod",
  fingerprintSha256: fingerprint,
  certificateSerial: "1ab",
  status: "active",
  issuedAt: "2026-09-01T00:00:00Z",
  expiresAt: "2026-10-01T00:00:00Z",
  protocolCapabilities: ["agent-api-v1"],
};

function spoofedHeaders(proxySecret = secret) {
  return new Headers({
    "x-insideer-proxy-secret": proxySecret,
    "x-insideer-mtls-verified": "SUCCESS",
    "x-insideer-client-cert-fingerprint": fingerprint,
    "x-insideer-client-cert-serial": "01AB",
    "x-agent-device-id": "device-1",
    "x-agent-tenant-id": "tenant-a",
    "x-agent-environment-id": "prod",
  });
}

test("mTLS identity headers are not authoritative without the declared network boundary", () => {
  const headers = spoofedHeaders();
  const trusted = trustedProxyBoundarySatisfied(headers, {
    enabled: true,
    networkBoundaryDeclared: false,
    expectedSharedSecret: secret,
  });
  assert.equal(trusted, false);
  assert.equal(extractTrustedMtlsPeer(headers, trusted), null);
});

test("wrong proxy hop secret fails closed even when all mTLS headers are spoofed", () => {
  const headers = spoofedHeaders("wrong".repeat(10));
  const trusted = trustedProxyBoundarySatisfied(headers, {
    enabled: true,
    networkBoundaryDeclared: true,
    expectedSharedSecret: secret,
  });
  assert.equal(trusted, false);
  assert.equal(extractTrustedMtlsPeer(headers, trusted), null);
});

test("declared boundary plus correct hop authentication permits canonical peer metadata", () => {
  const headers = spoofedHeaders();
  const trusted = trustedProxyBoundarySatisfied(headers, {
    enabled: true,
    networkBoundaryDeclared: true,
    expectedSharedSecret: secret,
  });
  assert.equal(trusted, true);
  assert.deepEqual(extractTrustedMtlsPeer(headers, trusted), {
    fingerprintSha256: fingerprint,
    certificateSerial: "1ab",
  });
});

test("device claim headers are assertions only: omission does not widen credential scope and mismatch fails", () => {
  assert.equal(evaluateDeviceCredential(credential, {}, now).code, "SERIAL_MISMATCH");
  assert.equal(evaluateDeviceCredential(credential, { tenantId: "tenant-b" }, now).code, "TENANT_MISMATCH");
  assert.equal(evaluateDeviceCredential(credential, { deviceId: "device-2" }, now).code, "DEVICE_MISMATCH");
  assert.equal(evaluateDeviceCredential(credential, { environmentId: "dev" }, now).code, "ENVIRONMENT_MISMATCH");
});

test("trusted proxy hop secret supports one bounded previous-key rotation window", () => {
  const oldSecret = "o".repeat(48);
  const headers = spoofedHeaders(oldSecret);
  assert.equal(trustedProxyBoundarySatisfied(headers, {
    enabled: true,
    networkBoundaryDeclared: true,
    expectedSharedSecret: secret,
    previousSharedSecret: oldSecret,
    previousSecretExpiresAt: "2026-09-15T17:05:00Z",
    nowMs: now,
  }), true);
  assert.equal(trustedProxyBoundarySatisfied(headers, {
    enabled: true,
    networkBoundaryDeclared: true,
    expectedSharedSecret: secret,
    previousSharedSecret: oldSecret,
    previousSecretExpiresAt: "2026-09-15T16:59:59Z",
    nowMs: now,
  }), false);
  assert.equal(trustedProxyBoundarySatisfied(spoofedHeaders(""), {
    enabled: true,
    networkBoundaryDeclared: true,
    expectedSharedSecret: secret,
    nowMs: now,
  }), false);
});
