import assert from "node:assert/strict";
import test from "node:test";
import { projectAgentTelemetry } from "../../src/domain/truth/agent-telemetry.ts";
const now = new Date("2026-11-29T12:00:00Z");
const scope = { tenantId: "t", organizationId: "o", environmentId: "e", deviceId: "d" };
const agent = {
  ...scope,
  enabled: true,
  lastHeartbeatAt: now.toISOString(),
  queuedTelemetryEvents: 0,
  sensorStates: [{ supported: true, state: "active" }],
};
const event = {
  ...scope,
  truthState: "provider_observed",
  ingestedAt: now.toISOString(),
  occurredAt: now.toISOString(),
};
const project = (a = {}, e = event) => projectAgentTelemetry({ ...agent, ...a }, e, now, 120);
test("no persisted telemetry cannot be promoted by an empty queue", () =>
  assert.equal(project({}, null), "not_available"));
test("persisted telemetry remains streaming after queue drain", () => assert.equal(project(), "streaming"));
test("pending events alone establish delivery delay, not ingestion", () =>
  assert.equal(project({ queuedTelemetryEvents: 3 }, null), "delayed"));
test("unavailable provider does not become streaming from historical evidence", () =>
  assert.equal(project({ sensorStates: [{ supported: false, state: "not_supported" }] }), "delayed"));
test("disabled collection remains disabled", () =>
  assert.equal(project({ sensorStates: [{ supported: true, state: "disabled" }] }), "disabled"));
test("stale ingestion is delayed even while heartbeat is fresh", () =>
  assert.equal(project({}, { ...event, ingestedAt: "2026-11-29T11:57:59Z" }), "delayed"));
test("a newly delivered stale backlog is not current telemetry", () =>
  assert.equal(project({}, { ...event, occurredAt: "2026-11-29T11:57:59Z" }), "delayed"));
test("offline Agent cannot remain streaming", () =>
  assert.equal(project({ lastHeartbeatAt: "2026-11-29T11:57:59Z" }), "delayed"));
test("ingestion error is not hidden by a recent event", () =>
  assert.equal(project({ lastError: "delivery failed" }), "delayed"));
test("reconnection needs both fresh heartbeat and persisted evidence", () => {
  assert.equal(project({ lastHeartbeatAt: "2026-11-29T11:57:59Z" }), "delayed");
  assert.equal(project(), "streaming");
});
for (const key of ["tenantId", "organizationId", "environmentId", "deviceId"])
  test("reject telemetry evidence from another " + key, () =>
    assert.equal(project({}, { ...event, [key]: "other" }), "not_available"),
  );
test("simulated events do not establish native ingestion", () =>
  assert.equal(project({}, { ...event, truthState: "simulated" }), "not_available"));
test("future or malformed receipt cannot establish freshness", () => {
  for (const value of ["invalid", "2026-11-29T12:00:01Z"])
    assert.notEqual(project({}, { ...event, ingestedAt: value }), "streaming");
});

test("partial or delayed evidence is not current provider observation", () => {
  for (const truthState of ["partial", "delayed"]) assert.equal(project({}, { ...event, truthState }), "delayed");
});
