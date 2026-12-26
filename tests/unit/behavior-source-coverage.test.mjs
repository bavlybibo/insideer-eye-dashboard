import test from "node:test";
import assert from "node:assert/strict";
import { validateBehaviorCoverage, coverageForDay } from "../../src/lib/behavior-intelligence/coverage.ts";
import { assertBehaviorActorProof } from "../../src/lib/behavior-intelligence/actor-proof.ts";
import { aggregateBehaviorDay } from "../../src/lib/behavior-intelligence/telemetry.ts";
import { calculateBehaviorFeatures } from "../../src/lib/behavior-intelligence/features.ts";
const scope = { tenantId: "controlled-t", organizationId: "controlled-o", environmentId: "controlled-e" };
const date = "2026-12-05",
  start = date + "T00:00:00Z",
  mid = date + "T12:00:00Z",
  end = "2026-12-06T00:00:00Z";
const bindings = [{ ...scope, deviceId: "endpoint", localActor: "kernel-actor", userId: "test-user", verified: true }];
function receipt(extra = {}) {
  return {
    contract: "behavior-source-coverage-v1",
    provider: "linux_audit_behavior_v1",
    category: "logon_events",
    localActor: "kernel-actor",
    scopeHash: "a".repeat(64),
    generation: "boot-one",
    sequence: 0,
    previousHash: null,
    startUtc: start,
    endUtc: end,
    monotonicDurationMs: 86400000,
    state: "complete",
    nativeLost: 0,
    dropped: 0,
    unresolvedActors: 0,
    clockDiscontinuities: 0,
    evidenceIds: [],
    ...extra,
  };
}
function stored(r, eventId = "receipt") {
  return { ...r, eventId, receiptHash: validateBehaviorCoverage(r, "linux", end) };
}
function event(extra = {}) {
  return {
    ...scope,
    eventId: "audit-1",
    deviceId: "endpoint",
    userId: "kernel-actor",
    occurredAt: mid,
    eventType: "session_logon",
    truthState: "provider_observed",
    metadata: {
      actorAttribution: "kernel_audit_loginuid",
      actorKind: "user",
      behaviorProvider: "linux_audit_behavior_v1",
      behaviorScopeHash: "a".repeat(64),
    },
    ...extra,
  };
}
test("source receipt enforces actual platform, loss, clock, bounds and chain shape", () => {
  for (const extra of [
    { nativeLost: null },
    { nativeLost: 1 },
    { dropped: 1 },
    { unresolvedActors: 1 },
    { clockDiscontinuities: 1 },
    { monotonicDurationMs: 1 },
    { sequence: 1 },
    { endUtc: "2026-12-07T00:00:00Z" },
    { extra: true },
    { evidenceIds: Array(129).fill("x") },
  ])
    assert.throws(() => validateBehaviorCoverage(receipt(extra), "linux", end));
  assert.throws(() => validateBehaviorCoverage(receipt(), "windows", end));
  assert.doesNotThrow(() => validateBehaviorCoverage(receipt({ state: "partial", nativeLost: null }), "linux", end));
});
test("adjacent chained source receipts establish a closed day, gaps and conflicts do not", () => {
  const a = stored(receipt({ endUtc: mid, monotonicDurationMs: 43200000 }), "a");
  const b = stored(
    receipt({ startUtc: mid, monotonicDurationMs: 43200000, sequence: 1, previousHash: a.receiptHash }),
    "b",
  );
  const collapse = (rs) => coverageForDay(scope, "test-user", "endpoint", date, rs);
  assert.equal(collapse([b, a, a])[0].state, "complete");
  assert.equal(collapse([b])[0].state, "partial");
  assert.equal(
    collapse([
      a,
      stored(
        receipt({
          startUtc: "2026-12-05T12:00:01Z",
          monotonicDurationMs: 43199000,
          sequence: 1,
          previousHash: a.receiptHash,
        }),
      ),
    ])[0].state,
    "partial",
  );
  assert.equal(
    collapse([
      a,
      stored(receipt({ startUtc: mid, monotonicDurationMs: 43200000, sequence: 1, previousHash: "f".repeat(64) })),
    ])[0].state,
    "partial",
  );
  assert.ok(
    collapse([
      stored(receipt()),
      stored(receipt({ generation: "conflicting-boot", state: "partial", nativeLost: null })),
    ]).every((w) => w.state === "partial"),
  );
  assert.throws(() => collapse([{ ...a, receiptHash: "0".repeat(64) }]));
});
test("actor binding needs a real source event in the exact endpoint and environment", () => {
  assert.doesNotThrow(() => assertBehaviorActorProof(scope, "endpoint", "kernel-actor", event(), "linux"));
  for (const e of [
    undefined,
    event({ deviceId: "other" }),
    event({ environmentId: "foreign" }),
    event({ userId: "owner-inferred" }),
    event({ truthState: "simulated" }),
    event({ metadata: { actorAttribution: "foreground_context_only" } }),
  ])
    assert.throws(() => assertBehaviorActorProof(scope, "endpoint", "kernel-actor", e, "linux"));
});
test("controlled source fixture traverses attribution, receipt reduction, aggregation and frozen feature semantics", () => {
  // These are explicitly constructed test records, not native runtime evidence.
  const windows = ["logon_events", "file_events", "device_events"].flatMap((category) =>
    coverageForDay(scope, "test-user", "endpoint", date, [stored(receipt({ category }), category)]),
  );
  const events = [event(), event({ eventId: "audit-2", eventType: "file_modified" })];
  const daily = aggregateBehaviorDay(scope, "test-user", date, "Etc/UTC", end, events, bindings, windows);
  assert.deepEqual(daily.row.counts, { logon_events: 1, file_events: 1, device_events: 0 });
  assert.deepEqual(daily.row.coverage, {
    logon_events: "complete",
    file_events: "complete",
    device_events: "complete",
  });
  const features = calculateBehaviorFeatures(daily.row, []);
  assert.equal(features.status, "ready");
  assert.deepEqual(features.vector, [1, 0, 0, 0, 1, 1, 0, 0, 0, 1, 0, 0, 0, 0, 1, 5, 1]);
  const overlap = event({
    eventId: "inotify-duplicate",
    eventType: "file_modified",
    metadata: { behaviorProvider: "inotify", sourceProcessResolved: true },
  });
  assert.equal(
    aggregateBehaviorDay(scope, "test-user", date, "Etc/UTC", end, [...events, overlap], bindings, windows)
      .observedCounts.file_events,
    1,
  );
  const incomplete = aggregateBehaviorDay(
    scope,
    "test-user",
    date,
    "Etc/UTC",
    end,
    events,
    bindings,
    windows.filter((w) => w.category !== "device_events"),
  );
  assert.equal(incomplete.row.counts.device_events, null);
  assert.equal(calculateBehaviorFeatures(incomplete.row, []).status, "missing_coverage");
});

test("actor source proof must match the enrolled operating system", () => {
  assert.throws(() => assertBehaviorActorProof(scope, "endpoint", "kernel-actor", event(), "windows"));
});
