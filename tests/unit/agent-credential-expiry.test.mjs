import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import loadTypescript from "../helpers/load-typescript.cjs";
const path = (file) => fileURLToPath(new URL("../../src/" + file, import.meta.url));
const secrets = loadTypescript(path("lib/agents/secrets.ts"));
const generated = secrets.createAgentCredential();
const scope = { tenantId: "t", organizationId: "o", environmentId: "e" };
async function authenticate(overrides = {}, options = {}) {
  const usage = [],
    audits = [];
  const credential = {
    ...scope,
    id: "c",
    agentId: "a",
    keyId: generated.keyId,
    secretHash: secrets.hashOpaqueSecret(generated.secret),
    expiresAt: new Date(Date.now() + 3600000).toISOString(),
    ...overrides,
  };
  const repository = {
    providerMode: "postgres",
    findCredentialByKeyId: async () => credential,
    getAgentById: async () => ({ id: "a", deviceId: "d", enabled: !options.disabled }),
    updateCredentialUsage: async (...args) => {
      usage.push(args);
      return options.active !== false;
    },
    createAuditEvent: async (value) => audits.push(value),
  };
  const { authenticateAgent } = loadTypescript(path("lib/agents/auth.ts"), {
    "@/repositories/agent-control-plane.repository.factory": { getAgentControlPlaneRepository: () => repository },
    "@/lib/agents/config": { getAgentControlPlaneConfig: () => ({ authMode: "legacy-bearer", credentialTtlDays: 30 }) },
    "@/lib/agents/rate-guard": { checkAgentRateLimit: () => ({ ok: true }) },
    "@/lib/security/client-address": { trustedClientAddress: () => "127.0.0.1" },
    "@/lib/agents/device-identity": {
      authenticateAgentDevicePeer: () => {
        throw new Error("unexpected fallback");
      },
    },
  });
  const request = new Request("http://127.0.0.1/api/agent/v1/heartbeat", {
    headers: {
      authorization: "Bearer " + (options.token ?? generated.credential),
      "x-agent-id": options.agentId ?? "a",
      ...options.headers,
    },
  });
  const result = await authenticateAgent(request);
  assert.equal(credential.expiresAt, overrides.expiresAt ?? credential.expiresAt);
  return { result, usage, audits, credential };
}
test("near-expiry authentication records usage without silently renewing authority", async () => {
  const { result, usage } = await authenticate();
  assert.equal(result.ok, true);
  assert.equal(usage.length, 1);
  assert.equal(usage[0].length, 2);
  assert.equal(result.identity.agentId, "a");
  assert.equal(result.identity.environmentId, "e");
});
test("expired credential is denied before usage update", async () => {
  const h = await authenticate({ expiresAt: new Date(Date.now() - 1000).toISOString() });
  assert.equal(h.result.code, "AGENT_CREDENTIAL_EXPIRED");
  assert.equal(h.usage.length, 0);
});
test("malformed or missing expiry fails closed", async () => {
  for (const expiresAt of ["invalid", "", undefined]) {
    const h = await authenticate({ expiresAt });
    assert.equal(h.result.code, "AGENT_CREDENTIAL_EXPIRED");
    assert.equal(h.usage.length, 0);
  }
});
test("revoked credential is denied", async () => {
  const h = await authenticate({ revokedAt: new Date().toISOString() });
  assert.equal(h.result.code, "AGENT_CREDENTIAL_REVOKED");
  assert.equal(h.usage.length, 0);
});
test("concurrent revocation or expiry at atomic usage update denies authentication", async () => {
  const h = await authenticate({}, { active: false });
  assert.equal(h.result.code, "AGENT_CREDENTIAL_INACTIVE");
});
test("wrong Agent binding is denied", async () => {
  const h = await authenticate({}, { agentId: "other" });
  assert.equal(h.result.code, "SCOPE_MISMATCH");
  assert.equal(h.usage.length, 0);
});
test("wrong secret is denied without recording plaintext", async () => {
  const other = secrets.createAgentCredential();
  const h = await authenticate({}, { token: "ie_agent_" + generated.keyId + "." + other.secret });
  assert.equal(h.result.code, "AGENT_CREDENTIAL_INVALID");
  assert.equal(h.usage.length, 0);
  assert.equal(JSON.stringify(h.audits).includes(other.secret), false);
});
test("disabled Agent is denied", async () => {
  const h = await authenticate({}, { disabled: true });
  assert.equal(h.result.status, 403);
  assert.equal(h.usage.length, 0);
});
test("repository usage patch is atomic, expiry-preserving and revocation-guarded", async () => {
  const { updateCredentialUsage } = loadTypescript(path("repositories/postgres-agent/credential-store.ts"));
  const calls = [];
  const sql = async (strings, ...values) => {
    calls.push({ text: strings.join("?"), values });
    return [{ id: "c" }];
  };
  assert.equal(await updateCredentialUsage(sql, "c", "2026-11-29T12:00:00Z"), true);
  assert.equal(calls.length, 1);
  assert.match(calls[0].text, /jsonb_set\(record/);
  assert.match(calls[0].text, /revoked_at is null/);
  assert.match(calls[0].text, /expires_at > /);
  assert.doesNotMatch(calls[0].text, /expires_at\s*=/);
  assert.equal(await updateCredentialUsage(async () => [], "c", "2026-11-29T12:00:00Z"), false);
});

test("supplied device and scope claims must match before credential usage is updated", async () => {
  for (const header of [
    "x-agent-device-id",
    "x-agent-tenant-id",
    "x-agent-organization-id",
    "x-agent-environment-id",
  ]) {
    const h = await authenticate({}, { headers: { [header]: "foreign-identity" } });
    assert.equal(h.result.status, 403);
    assert.equal(h.result.code, "SCOPE_MISMATCH");
    assert.equal(h.usage.length, 0);
    assert.equal(h.audits[0].details.mismatchedHeader, header);
    assert.equal(JSON.stringify(h.audits).includes("foreign-identity"), false);
  }
});
test("matching optional claims preserve existing Windows and Linux credential authority", async () => {
  const h = await authenticate(
    {},
    {
      headers: {
        "x-agent-device-id": "d",
        "x-agent-tenant-id": "t",
        "x-agent-organization-id": "o",
        "x-agent-environment-id": "e",
      },
    },
  );
  assert.equal(h.result.ok, true);
  assert.equal(h.result.identity.deviceId, "d");
  assert.equal(h.usage.length, 1);
});
