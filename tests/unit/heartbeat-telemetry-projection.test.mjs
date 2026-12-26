import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import loadTypescript from "../helpers/load-typescript.cjs";
const file = fileURLToPath(new URL("../../src/services/agent-control-plane/heartbeat.service.ts", import.meta.url));
const identity = { tenantId: "t", organizationId: "o", environmentId: "e", agentId: "a", deviceId: "d" };
async function heartbeat(event, overrides = {}) {
  const now = new Date().toISOString(),
    observations = [],
    writes = [];
  const existing = {
    ...identity,
    id: "a",
    enabled: true,
    version: "1",
    latestVersion: "1",
    status: "healthy",
    policyState: "acknowledged",
    capabilities: ["health"],
    sensorStates: [],
    telemetryState: "streaming",
    lastEventAt: "2026-01-01T00:00:00Z",
  };
  const repo = {
    getAgent: async (scope, id) => {
      assert.equal(scope, identity);
      assert.equal(id, identity.agentId);
      return existing;
    },
    insertHeartbeat: async () => ({ created: true }),
    updateAgent: async (value) => writes.push(value),
    findEnrollmentById: async () => null,
    insertAuthorityReceipt: async () => {},
  };
  const { processAgentHeartbeat } = loadTypescript(file, {
    "@/repositories/agent-control-plane.repository.factory": { getAgentControlPlaneRepository: () => repo },
    "@/repositories/insider-risk.repository.factory": {
      getInsiderRiskRepository: () => ({
        getLatestDeviceTelemetryEvent: async (scope, id) => {
          observations.push({ scope, id });
          return event
            ? { ...identity, truthState: "provider_observed", occurredAt: now, ingestedAt: now, ...event }
            : null;
        },
      }),
    },
    "@/services/agent-control-plane/audit": { auditAgentControlPlaneEvent: async () => {} },
  });
  const input = {
    heartbeatId: "h",
    agent: { version: "1" },
    resources: {},
    policy: { id: "p", version: "1", state: "acknowledged" },
    sensors: [{ id: "health", supported: true, state: "active" }],
    clock: { skewSeconds: 0 },
    integrity: { state: "verified" },
    telemetry: { queueDepth: 0, ...overrides },
  };
  const result = await processAgentHeartbeat(identity, input, "c");
  assert.equal(result.accepted, true);
  assert.equal(writes.length, 1);
  assert.deepEqual(observations, [{ scope: identity, id: identity.deviceId }]);
  assert.equal(
    writes[0].lastEventAt,
    existing.lastEventAt,
    "heartbeat must not overwrite ingestion history with a queue timestamp",
  );
  return writes[0];
}
test("real heartbeat service retains scoped ingestion truth when queue has drained", async () =>
  assert.equal((await heartbeat({})).telemetryState, "streaming"));
test("real heartbeat service does not promote an unpersisted queue event", async () =>
  assert.equal((await heartbeat(null, { lastEventAt: new Date().toISOString() })).telemetryState, "not_available"));
test("real heartbeat service denies foreign-scope evidence", async () =>
  assert.equal((await heartbeat({ environmentId: "other" })).telemetryState, "not_available"));
test("real heartbeat service keeps current delivery and pending queue evidence separate", async () => {
  const delivered = await heartbeat({}, { queueDepth: 2 });
  assert.equal(delivered.telemetryState, "streaming");
  assert.equal(delivered.queuedTelemetryEvents, 2);
  assert.equal((await heartbeat(null, { queueDepth: 2 })).telemetryState, "delayed");
  assert.equal((await heartbeat({ ingestedAt: new Date(Date.now() - 121000).toISOString() }, { queueDepth: 2 })).telemetryState, "delayed");
});
