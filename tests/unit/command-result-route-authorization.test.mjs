import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import load from "../helpers/load-typescript.cjs";
const file = (path) => fileURLToPath(new URL("../../src/" + path, import.meta.url));
const errors = load(file("services/agent-control-plane/errors.ts"));
const identity = {
  tenantId: "synthetic-t",
  organizationId: "synthetic-o",
  environmentId: "synthetic-e",
  agentId: "synthetic-agent",
  deviceId: "synthetic-device",
};
const when = new Date(Date.now() - 1000).toISOString();
const payload = {
  schemaVersion: "1.0",
  state: "completed",
  startedAt: when,
  finishedAt: when,
  summary: "Synthetic result",
  details: { policyReachable: true },
  evidence: { integrityHash: "0".repeat(64), observedAt: when },
  receipt: {
    schemaVersion: "1.0",
    commandId: "synthetic-command",
    commandType: "refresh_policy",
    agentReceivedAt: when,
    executionStartedAt: when,
    verificationObservedAt: when,
    verificationState: "provider_confirmed",
    targetVerified: false,
    rollbackAvailable: false,
  },
  version: 4,
};
async function request(auth, body = payload) {
  let calls = 0,
    received;
  const { POST } = load(file("app/api/agent/v1/commands/[commandId]/result/route.ts"), {
    "@/lib/agents/auth": { authenticateAgent: async () => auth },
    "@/services/agent-control-plane.service": {
      ...errors,
      completeAgentCommand: async (who, id, input) => {
        calls++;
        received = { who, id, input };
        return { id, state: "completed" };
      },
    },
  });
  const response = await POST(
    new Request("http://127.0.0.1/api/agent/v1/commands/synthetic-command/result", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
    { params: Promise.resolve({ commandId: "synthetic-command" }) },
  );
  return { response, calls, received };
}
for (const [code, status] of [
  ["AGENT_CREDENTIAL_REVOKED", 401],
  ["AGENT_CREDENTIAL_EXPIRED", 401],
  ["AGENT_CREDENTIAL_INVALID", 401],
  ["SCOPE_MISMATCH", 403],
  ["AGENT_NOT_FOUND", 403],
])
  test("actual result route denies " + code + " before parsing or persistence", async () => {
    const r = await request({ ok: false, status, code, message: "Synthetic denial" }, "invalid json");
    assert.equal(r.response.status, status);
    assert.equal(r.calls, 0);
  });
test("actual result route forwards only authenticated identity and validated result", async () => {
  const r = await request({ ok: true, identity });
  assert.equal(r.response.status, 200);
  assert.equal(r.calls, 1);
  assert.deepEqual(r.received.who, identity);
  assert.equal(r.received.id, "synthetic-command");
});
for (const [name, body] of [
  ["unsupported version", { ...payload, schemaVersion: "9.0" }],
  ["missing receipt", { ...payload, receipt: undefined }],
  ["scope injection", { ...payload, tenantId: "other" }],
  ["malformed result", { ...payload, version: -1 }],
])
  test("actual result route rejects " + name, async () => {
    const r = await request({ ok: true, identity }, body);
    assert.equal(r.response.status, 422);
    assert.equal(r.calls, 0);
  });
