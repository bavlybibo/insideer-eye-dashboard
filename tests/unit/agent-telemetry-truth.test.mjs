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

test("current partial observations prove delivery without upgrading collection truth", () => {
  const partial = { ...event, truthState: "partial" };
  assert.equal(project({}, partial), "streaming");
  assert.equal(partial.truthState, "partial");
  assert.equal(project({}, { ...partial, occurredAt: "2026-11-29T11:57:59Z" }), "delayed");
  assert.equal(project({}, { ...event, truthState: "delayed" }), "delayed");
});

test("ingestion preserves exact uint64 native generations and rejects rounded numbers", async () => {
  const { default: load } = await import("../helpers/load-typescript.cjs");
  const { agentEventSchema } = load("src/schemas/agent-control-plane.schema.ts");
  const base = {
    ...scope,
    eventId: "fixture-event-01",
    schemaVersion: "1.0",
    occurredAt: now.toISOString(),
    source: "insideer-eye-endpoint-agent",
    eventType: "process_start",
    severity: "informational",
    privacyClassification: "personal",
    truthState: "provider_observed",
    correlationId: "fixture",
    confidence: 100,
    metadata: { nativeProcessCreationTime100ns: "134413956011234567" },
  };
  for (const invalid of [
    { source: "untrusted-import" },
    { truthState: "simulated" },
    { metadata: { rawFileContent: "not-collected" } },
  ]) {
    assert.equal(agentEventSchema.safeParse({ ...base, ...invalid }).success, false);
  }
  const accepted = agentEventSchema.parse(base);
  assert.equal(accepted.metadata.nativeProcessCreationTime100ns, "134413956011234567");
  for (const invalid of [134413956011234567, "18446744073709551616", "0", "1e17", "-1"]) {
    assert.equal(
      agentEventSchema.safeParse({ ...base, metadata: { nativeProcessCreationTime100ns: invalid } }).success,
      false,
    );
  }
  const audit = {
    ...base,
    eventType: "file_write_access",
    truthState: "partial",
    userId: "windows-sid-sha256:" + "a".repeat(64),
    file: { pathHash: "b".repeat(64) },
    behavior: {
      schemaVersion: "1.0",
      provider: "data_movement.windows_file_audit",
      truthClass: "OBSERVED",
      temporalClass: "HISTORY",
      operation: "WRITE_ACCESS_USED",
      operationSemantics: "AUDITED_ACCESS_USED",
      pathExposure: "HASHED_PATH",
    },
    metadata: {
      actorAttribution: "native_audit_subject_sid",
      actorKind: "security_principal",
      auditEventId: 4663,
      auditRecordId: "123",
      accessMask: 2,
      observedProcessId: 42,
      observationMode: "native_audit_record",
      objectType: "file_system_object",
      pathStoredAsHash: true,
      rawFileContentCollected: false,
      rawSubjectSidCollected: false,
    },
  };
  assert.equal(agentEventSchema.safeParse(audit).success, true);
  for (const mutation of [
    { userId: undefined },
    { truthState: "provider_observed" },
    { file: {} },
    { behavior: undefined },
    { metadata: { ...audit.metadata, accessMask: 1 } },
    { metadata: { ...audit.metadata, observedProcessId: 0 } },
    { metadata: { ...audit.metadata, auditRecordId: "18446744073709551616" } },
    { metadata: { ...audit.metadata, actorAttribution: "foreground_context_only" } },
  ]) {
    assert.equal(agentEventSchema.safeParse({ ...audit, ...mutation }).success, false);
  }
});

test("fresh persisted delivery stays separate from degraded optional collection", () => {
  assert.equal(
    project({
      sensorStates: [
        { supported: true, state: "active" },
        { supported: true, state: "degraded" },
      ],
    }),
    "streaming",
  );
  assert.equal(project({ sensorStates: [{ supported: true, state: "degraded" }] }), "delayed");
  assert.equal(
    project(
      {
        sensorStates: [
          { supported: true, state: "active" },
          { supported: true, state: "error" },
        ],
      },
      null,
    ),
    "not_available",
  );
});

test("an in-flight microbatch does not conceal current persisted delivery or erase the queue", () => {
  const current = { ...agent, queuedTelemetryEvents: 1 };
  assert.equal(projectAgentTelemetry(current, event, now, 120), "streaming");
  assert.equal(current.queuedTelemetryEvents, 1);
  assert.equal(projectAgentTelemetry(current, null, now, 120), "delayed");
  assert.equal(projectAgentTelemetry(current, { ...event, ingestedAt: "2026-11-29T11:57:59Z" }, now, 120), "delayed");
});
