import assert from "node:assert/strict";
import test from "node:test";

import { evaluateDeviceCredential, extractTrustedMtlsPeer } from "../../src/lib/agents/device-identity-core.ts";

const fingerprint = "a".repeat(64);
const now = Date.parse("2026-09-15T17:00:00Z");
function credential(overrides = {}) {
  return {
    id: "cred-1", agentId: "agent-1", deviceId: "device-1", tenantId: "tenant-a", organizationId: "org-a", environmentId: "prod",
    fingerprintSha256: fingerprint, certificateSerial: "01AB", status: "active", issuedAt: "2026-09-01T00:00:00Z",
    expiresAt: "2026-10-01T00:00:00Z", protocolCapabilities: ["agent-api-v1"], ...overrides,
  };
}
function headers(values) { return new Headers(values); }

test("mTLS metadata is ignored unless it came through the trusted proxy boundary", () => {
  const h = headers({ "x-insideer-mtls-verified": "SUCCESS", "x-insideer-client-cert-fingerprint": `sha256:${fingerprint}` });
  assert.equal(extractTrustedMtlsPeer(h, false), null);
  assert.equal(extractTrustedMtlsPeer(h, true)?.fingerprintSha256, fingerprint);
});

test("invalid or unverified certificate metadata fails closed", () => {
  assert.equal(extractTrustedMtlsPeer(headers({ "x-insideer-mtls-verified": "FAILED", "x-insideer-client-cert-fingerprint": fingerprint }), true), null);
  assert.equal(extractTrustedMtlsPeer(headers({ "x-insideer-mtls-verified": "SUCCESS", "x-insideer-client-cert-fingerprint": "not-a-fingerprint" }), true), null);
});

test("active credential authorizes only its bound device tenant environment and serial", () => {
  assert.deepEqual(evaluateDeviceCredential(credential(), { deviceId: "device-1", tenantId: "tenant-a", environmentId: "prod", certificateSerial: "01AB" }, now), { ok: true });
  assert.equal(evaluateDeviceCredential(credential(), { deviceId: "device-2" }, now).code, "DEVICE_MISMATCH");
  assert.equal(evaluateDeviceCredential(credential(), { tenantId: "tenant-b" }, now).code, "TENANT_MISMATCH");
  assert.equal(evaluateDeviceCredential(credential(), { environmentId: "dev" }, now).code, "ENVIRONMENT_MISMATCH");
  assert.equal(evaluateDeviceCredential(credential(), { certificateSerial: "02CD" }, now).code, "SERIAL_MISMATCH");
  assert.equal(evaluateDeviceCredential(credential(), {}, now).code, "SERIAL_MISMATCH");
  assert.deepEqual(evaluateDeviceCredential(credential(), { certificateSerial: "00:01:ab" }, now), { ok: true });
});

test("revoked expired and rotated-old credentials fail closed after grace", () => {
  assert.equal(evaluateDeviceCredential(credential({ status: "revoked", revokedAt: "2026-09-10T00:00:00Z" }), {}, now).code, "REVOKED");
  assert.equal(evaluateDeviceCredential(credential({ expiresAt: "2026-09-15T16:59:59Z" }), {}, now).code, "EXPIRED");
  assert.deepEqual(evaluateDeviceCredential(credential({ status: "rotated", rotatedAt: "2026-09-15T16:50:00Z", graceUntil: "2026-09-15T17:05:00Z" }), { certificateSerial: "01AB" }, now), { ok: true });
  assert.equal(evaluateDeviceCredential(credential({ status: "rotated", rotatedAt: "2026-09-15T16:00:00Z", graceUntil: "2026-09-15T16:30:00Z" }), {}, now).code, "ROTATED");
});
