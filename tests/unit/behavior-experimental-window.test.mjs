import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import load from "../helpers/load-typescript.cjs";
import {
  experimentalWindowIdentity,
  prepareExperimentalWindow,
  validateExperimentalWindow,
} from "../../src/lib/behavior-intelligence/experimental-window.ts";
import { validateBehaviorCoverage } from "../../src/lib/behavior-intelligence/coverage.ts";
import { behaviorCategories, behaviorModel } from "../../src/lib/behavior-intelligence/features.ts";

// Constructed source fixtures exercise the real reducer; none are native runtime evidence.
const scope = { tenantId: "t", organizationId: "o", environmentId: "e" };
const userId = "directory-user",
  actor = "loginuid-user",
  deviceId = "endpoint";
const window = { deviceId, startUtc: "2026-12-05T12:00:00.000Z", endUtc: "2026-12-05T12:02:00.000Z" };
const now = "2026-12-05T13:00:00.000Z";
const boot = "12345678-1234-1234-1234-123456789012";
const bindings = [{ ...scope, deviceId, localActor: actor, userId, verified: true }];
function event(extra = {}) {
  return {
    ...scope,
    eventId: "action",
    deviceId,
    userId: actor,
    eventType: "file_modified",
    occurredAt: window.startUtc,
    truthState: "provider_observed",
    metadata: {
      behaviorProvider: "linux_audit_behavior_v1",
      behaviorScopeHash: "a".repeat(64),
      actorAttribution: "kernel_audit_loginuid",
      actorKind: "user",
    },
    ...extra,
  };
}
function receipt(category, extra = {}) {
  const r = {
    contract: "behavior-source-coverage-v1",
    provider: "linux_audit_behavior_v1",
    category,
    localActor: actor,
    scopeHash: "a".repeat(64),
    generation: boot + ":collector",
    sequence: 0,
    previousHash: null,
    startUtc: window.startUtc,
    endUtc: window.endUtc,
    state: "complete",
    nativeLost: 0,
    dropped: 0,
    unresolvedActors: 0,
    clockDiscontinuities: 0,
    evidenceIds: [],
    ...extra,
  };
  r.monotonicDurationMs = Date.parse(r.endUtc) - Date.parse(r.startUtc);
  const proof = {
    contract: "linux-native-source-proof-v1",
    sourceBatchSha256: "b".repeat(64),
    generation: r.generation,
    scopeHash: r.scopeHash,
    auditDeliveryProven: true,
    dispatcherKnown: true,
    dispatcherLost: 0,
    dispatcherDropped: 0,
    auditKernelLost: 0,
    barrierStart: `audit:${boot}:${(Date.parse(r.startUtc) / 1000).toFixed(3)}:1`,
    barrierEnd: `audit:${boot}:${(Date.parse(r.endUtc) / 1000).toFixed(3)}:2`,
    fileKnown: true,
    fileLost: 0,
    fileDropped: 0,
    fileUnsupported: 0,
    usbKnown: true,
    usbLost: 0,
    usbUnresolved: 0,
  };
  const id = `${category}-${r.sequence}-${r.generation}`;
  return {
    record: {
      ...scope,
      userId,
      deviceId,
      category,
      state: r.state,
      startUtc: r.startUtc,
      endUtc: r.endUtc,
      evidenceIds: [id],
      sourceEventId: id,
      receiptHash: validateBehaviorCoverage(r, "linux", r.endUtc),
      receipt: r,
      sourceProof: proof,
    },
    source: event({
      eventId: id,
      eventType: "behavior_coverage_report",
      occurredAt: r.endUtc,
      metadata: { behaviorCoverage: r, nativeCoverageProof: proof },
    }),
  };
}
function sources(extra = {}) {
  return {
    bindings,
    events: [event()],
    coverage: behaviorCategories.map((c) => receipt(c)),
    hasObservedHistory: false,
    ...extra,
  };
}
function prepare(s = sources(), w = window, clock = now) {
  return prepareExperimentalWindow(scope, userId, w, clock, "linux", s);
}

test("window bounds, UTC day, deterministic identity and due time are enforced", () => {
  const identity = experimentalWindowIdentity(scope, userId, window, now);
  assert.equal(identity.availableAt, now);
  assert.equal(
    identity.id,
    experimentalWindowIdentity(scope, userId, { ...window, startUtc: "2026-12-05T12:00:00Z" }, now).id,
  );
  assert.notEqual(
    identity.id,
    experimentalWindowIdentity({ ...scope, environmentId: "foreign" }, userId, window, now).id,
  );
  assert.notEqual(identity.id, experimentalWindowIdentity(scope, "other-user", window, now).id);
  assert.notEqual(identity.id, experimentalWindowIdentity(scope, userId, { ...window, deviceId: "other" }, now).id);
  assert.equal(
    experimentalWindowIdentity(scope, userId, window, window.startUtc).availableAt,
    "2026-12-05T12:03:30.000Z",
  );
  assert.doesNotThrow(() => validateExperimentalWindow({ ...window, endUtc: "2026-12-05T12:00:10Z" }, now));
  assert.doesNotThrow(() => validateExperimentalWindow({ ...window, endUtc: "2026-12-05T16:00:00Z" }, window.startUtc));
  for (const w of [
    { ...window, endUtc: "2026-12-05T12:00:09Z" },
    { ...window, endUtc: "2026-12-05T16:00:01Z" },
    { ...window, startUtc: "2026-12-05T23:59:50Z", endUtc: "2026-12-06T00:00:00Z" },
    { ...window, startUtc: "2026-02-30T12:00:00Z" },
    { ...window, endUtc: "2026-12-05T12:01:00+00:00" },
    { ...window, extra: true },
  ])
    assert.throws(() => validateExperimentalWindow(w, now), /BEHAVIOR_EXPERIMENT_INVALID_WINDOW/);
  assert.throws(() => validateExperimentalWindow(window, "2026-12-05T08:01:59Z"));
});

test("real interval counts, native normalization and frozen 17 Float32 cold semantics without daily rows", () => {
  const events = [
    event(),
    event(),
    event({ eventId: "session", eventType: "session_logon" }),
    event({ eventId: "outside", occurredAt: window.endUtc }),
    event({ eventId: "access", eventType: "file_write_access" }),
    event({ eventId: "fake", truthState: "simulated" }),
    event({ eventId: "snapshot", metadata: { observationMode: "snapshot" } }),
  ];
  const result = prepare(sources({ events }));
  assert.deepEqual(result.observedCounts, { logon_events: 1, file_events: 1, device_events: 0 });
  assert.deepEqual(result.features.vector, [1, 0, 0, 0, 1, 1, 0, 0, 0, 1, 0, 0, 0, 0, 1, 5, 1]);
  const bytes = Buffer.alloc(68);
  result.features.vector.forEach((v, i) => bytes.writeFloatLE(v, i * 4));
  assert.equal(result.features.vectorSha256, createHash("sha256").update(bytes).digest("hex"));
  assert.equal(result.features.historyRows, 0);
  assert.equal(result.features.experimentalHistorySelection, "zero_prior_actual_observed_daily_inputs");
  assert.equal(result.activity.timeline.length, 2);
  assert.equal(result.activity.timeline[0].file_events, 1);
  assert.deepEqual(result.sourceEventIds, ["action", "session"]);
  assert.ok(result.evidenceIds.includes("action"));
  assert.equal(result.row, undefined);
});

test("adjacent immutable receipt chains cover only the requested interval; gaps conflicts and missing proof fail", () => {
  const midpoint = "2026-12-05T12:01:00.000Z";
  const coverage = behaviorCategories.flatMap((c) => {
    const a = receipt(c, { startUtc: "2026-12-05T11:59:55.000Z", endUtc: midpoint });
    const b = receipt(c, {
      startUtc: midpoint,
      endUtc: "2026-12-05T12:02:05.000Z",
      sequence: 1,
      previousHash: a.record.receiptHash,
    });
    return [b, a, a];
  });
  assert.equal(prepare(sources({ coverage })).features.status, "ready");
  for (const mutate of [
    (s) => s.coverage.pop(),
    (s) => {
      s.coverage[0].record.sourceProof = null;
    },
    (s) => {
      s.coverage[0].source = null;
    },
    (s) => {
      s.coverage[0].source.truthState = "simulated";
    },
    (s) => {
      s.coverage[0].record.receiptHash = "f".repeat(64);
    },
    (s) => {
      s.coverage[0].record.sourceProof.dispatcherKnown = false;
    },
    (s) => {
      s.coverage[1].record.sourceProof.fileKnown = false;
    },
    (s) => {
      s.coverage[2].record.sourceProof.usbKnown = false;
    },
    (s) => {
      s.coverage[0] = receipt("logon_events", { startUtc: midpoint });
    },
    (s) => s.coverage.push(receipt("file_events", { generation: boot + ":conflict" })),
    (s) => s.coverage.push(receipt("file_events", { scopeHash: "f".repeat(64) })),
  ]) {
    const s = structuredClone(sources());
    mutate(s);
    assert.throws(() => prepare(s));
  }
  const broken = structuredClone(coverage);
  broken[0].record.receipt.previousHash = "f".repeat(64);
  broken[0].record.receiptHash = validateBehaviorCoverage(broken[0].record.receipt, "linux", now);
  assert.throws(() => prepare(sources({ coverage: broken })), /COVERAGE_NOT_ESTABLISHED/);
});

test("scope provider truth actor and conflicting event IDs cannot be counted", () => {
  for (const extra of [
    { tenantId: "foreign" },
    { organizationId: "foreign" },
    { environmentId: "foreign" },
    { deviceId: "foreign" },
    { userId: "foreign" },
    { truthState: "partial" },
    { metadata: { behaviorProvider: "inotify", behaviorScopeHash: "a".repeat(64) } },
    { metadata: { behaviorProvider: "linux_audit_behavior_v1", behaviorScopeHash: "f".repeat(64) } },
  ])
    assert.throws(() => prepare(sources({ events: [event(extra)] })));
  assert.throws(
    () => prepare(sources({ events: [event(), event({ eventType: "file_deleted" })] })),
    /CONFLICTING_EVENT_ID/,
  );
  for (const binding of [
    { ...bindings[0], verified: false },
    { ...bindings[0], environmentId: "foreign" },
  ])
    assert.throws(() => prepare(sources({ bindings: [binding] })));
  assert.throws(() => prepare(sources({ bindings: [...bindings, ...bindings] })));
});

test("no fabricated historical baseline or observation and no early execution", () => {
  assert.throws(() => prepare(sources({ hasObservedHistory: true })), /OBSERVED_HISTORY_UNSUPPORTED/);
  assert.throws(() => prepare(sources({ events: [] })), /UNOBSERVED_WINDOW/);
  assert.throws(() => prepare(sources(), window, window.startUtc), /WINDOW_NOT_ENDED/);
});

test("UI events and minute/hour timelines stay bounded while full evidence and counts are retained", () => {
  const long = { ...window, endUtc: "2026-12-05T16:00:00.000Z" },
    clock = "2026-12-05T17:00:00Z";
  const s = sources({
    events: Array.from({ length: 220 }, (_, i) =>
      event({ eventId: "event-" + i, occurredAt: new Date(Date.parse(window.startUtc) + i * 1000).toISOString() }),
    ),
    coverage: behaviorCategories.map((c) => receipt(c, { endUtc: long.endUtc })),
  });
  const result = prepare(s, long, clock);
  assert.equal(result.activity.events.length, 200);
  assert.equal(result.activityEventCount, 220);
  assert.equal(result.activityEventsTruncated, true);
  assert.equal(result.sourceEventIds.length, 220);
  assert.ok(result.evidenceIds.includes("event-219"));
  assert.equal(result.observedCounts.file_events, 220);
  assert.equal(result.activity.timeline.length, 4);
  assert.equal(
    result.activity.timeline.reduce((n, b) => n + b.file_events, 0),
    220,
  );
});

const file = (p) => fileURLToPath(new URL("../../src/" + p, import.meta.url));
test("actual execution uses the frozen worker request, suppresses alerts, and honestly persists source failures", async () => {
  const previous = process.env.BEHAVIOR_INFERENCE_ENABLED;
  process.env.BEHAVIOR_INFERENCE_ENABLED = "1";
  const identity = experimentalWindowIdentity(scope, userId, window, now);
  let input = sources(),
    predictionCalls = 0,
    workerFailure = false,
    result;
  const service = load(file("services/behavior-intelligence.service.ts"), {
    "@/lib/auth/tenant-context": { getTenantAuthRegistry: () => [] },
    "@/repositories/agent-control-plane.repository.factory": {
      getAgentControlPlaneRepository: () => ({ getAgentByDeviceId: async () => ({ os: "linux" }) }),
    },
    "@/repositories/behavior-intelligence.repository": {
      claimBehaviorAnalysis: async () => ({
        token: "lease",
        analysis: {
          user_id: userId,
          record: { provenance: "experimental_native_window", window, model: behaviorModel },
        },
      }),
      behaviorWindowSources: async () => input,
      finishBehaviorAnalysis: async (_s, _id, token, value, failed) => {
        assert.equal(token, "lease");
        result = { value, failed };
      },
    },
    "@/services/behavior-intelligence/inference": {
      predictBehavior: async (request) => {
        predictionCalls++;
        assert.deepEqual(request.features, prepare().features.vector);
        assert.equal(request.schemaSha256, behaviorModel.schemaSha256);
        if (workerFailure) throw new Error("BEHAVIOR_WORKER_FAILED");
        return { rawScore: 0.99, threshold: behaviorModel.threshold, alert: true };
      },
    },
  });
  try {
    assert.equal((await service.executeBehaviorJob(scope, identity.id)).status, "completed");
    assert.equal(result.failed, false);
    assert.equal(result.value.prediction.alert, false);
    assert.equal(result.value.prediction.experimentalThresholdExceeded, true);
    assert.equal(result.value.productionAlertSuppressed, true);
    assert.equal(result.value.features.historyRows, 0);
    input = sources({ coverage: [] });
    const failed = await service.executeBehaviorJob(scope, identity.id);
    assert.equal(failed.status, "failed");
    assert.match(failed.reason, /COVERAGE_NOT_ESTABLISHED/);
    assert.equal(predictionCalls, 1);
    assert.equal(result.failed, true);
    assert.equal(result.value.prediction, undefined);
    input = sources();
    workerFailure = true;
    assert.equal((await service.executeBehaviorJob(scope, identity.id)).reason, "BEHAVIOR_WORKER_FAILED");
    assert.equal(result.failed, true);
    assert.ok(result.value.evidenceIds.includes("action"));
    assert.equal(result.value.features.vectorSha256, prepare().features.vectorSha256);
    assert.equal(result.value.prediction, undefined);
  } finally {
    if (previous === undefined) delete process.env.BEHAVIOR_INFERENCE_ENABLED;
    else process.env.BEHAVIOR_INFERENCE_ENABLED = previous;
  }
});

test("actual repository stores experiments without daily pollution and keeps claims, sources and daily dedup scoped", async () => {
  const queries = [];
  let activeDirectory = true,
    nativeProof = event({ eventId: "proof" });
  const serverRecord = {
    evidenceIds: Array.from({ length: 220 }, (_, i) => "evidence-" + i),
    sourceEventIds: ["full-source"],
    coverageReceipts: [{ sourceProof: "retained" }],
  };
  const tx = async (parts, ...values) => {
    const sql = parts.join("?").replace(/\s+/g, " ");
    queries.push({ sql, values });
    if (sql.includes("select id from iam_users")) return activeDirectory ? [{ id: userId }] : [];
    if (sql.includes("select b.local_actor"))
      return [{ local_actor: actor, source_proof_event_id: "proof", proof: nativeProof }];
    if (sql.includes("select id,state,record")) return [{ id: "a", state: "pending", record: serverRecord }];
    return [];
  };
  tx.json = (v) => v;
  const repo = load(file("repositories/behavior-intelligence.repository.ts"), {
    "@/repositories/postgres-insider-risk/client": { getPostgresClient: () => tx },
    "@/repositories/postgres-insider-risk/rls": {
      withRlsScope: async (_tx, s, work) => {
        assert.deepEqual(s, scope);
        return work(tx);
      },
    },
  });
  const identity = experimentalWindowIdentity(scope, userId, window, now);
  const recorded = await repo.recordBehaviorExperiment(
    scope,
    {
      ...identity,
      userId,
      analysis: {
        ...scope,
        userId,
        date: identity.date,
        model: behaviorModel,
        window,
        provenance: "experimental_native_window",
      },
    },
    "linux",
  );
  assert.equal(queries.filter((q) => q.sql.includes("insert into behavior_daily_inputs")).length, 0);
  const schedule = queries.find((q) => q.sql.includes("insert into behavior_schedule_index"));
  assert.ok(schedule.sql.includes("available_at"));
  assert.ok(schedule.values.includes(now));
  assert.equal(recorded.record.evidenceIds.length, 200);
  assert.equal(recorded.record.evidenceCount, 220);
  assert.equal(recorded.record.sourceEventIds, undefined);
  assert.equal(recorded.record.coverageReceipts, undefined);
  const workspace = await repo.behaviorWorkspace(scope);
  assert.equal(workspace.analyses[0].record.evidenceIds.length, 200);
  assert.equal(workspace.analyses[0].record.evidenceTruncated, true);
  assert.equal(workspace.analyses[0].record.sourceEventIds, undefined);
  assert.equal(serverRecord.evidenceIds.length, 220);
  await repo.claimBehaviorAnalysis(scope, identity.id);
  const claim = queries.find((q) => q.sql.includes("update behavior_analyses"));
  assert.match(claim.sql, /window,endUtc/);
  assert.match(claim.sql, /s.available_at<=clock_timestamp\(\)/);
  assert.match(claim.sql, /attempt_token/);
  await repo.behaviorWindowSources(scope, userId, window, "linux");
  const events = queries.find((q) => q.sql.includes("select record from telemetry_events"));
  assert.ok(events.values.includes(window.startUtc));
  assert.ok(events.values.includes(window.endUtc));
  assert.match(events.sql, /limit 100001/);
  const coverage = queries.find((q) => q.sql.includes("select c.record,e.record as source"));
  assert.match(coverage.sql, /left join telemetry_events/);
  await repo.eligibleBehaviorUserDays(scope);
  const eligible = queries.find((q) => q.sql.includes("select distinct b.user_id"));
  assert.match(eligible.sql, /provenance.*is distinct from 'experimental_native_window'/);
  activeDirectory = false;
  await assert.rejects(
    () => repo.behaviorWindowSources(scope, userId, window, "linux"),
    /DIRECTORY_IDENTITY_NOT_FOUND/,
  );
  activeDirectory = true;
  nativeProof = null;
  await assert.rejects(() => repo.behaviorWindowSources(scope, userId, window, "linux"), /ACTOR_SOURCE_PROOF_REQUIRED/);
});
