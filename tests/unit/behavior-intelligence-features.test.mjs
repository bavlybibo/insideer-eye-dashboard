import assert from "node:assert/strict";
import test from "node:test";
import {
  behaviorFeatureNames,
  behaviorModel,
  calculateBehaviorFeatures,
  verifyBehaviorSchema,
} from "../../src/lib/behavior-intelligence/features.ts";
const row = (date, count = 1, extra = {}) => ({
  tenantId: "t",
  organizationId: "o",
  environmentId: "e",
  userId: "actual-user",
  timezone: "Etc/UTC",
  date,
  observed: true,
  closed: true,
  counts: { logon_events: count, file_events: count, device_events: count },
  coverage: { logon_events: "complete", file_events: "complete", device_events: "complete" },
  endpointIds: ["endpoint"],
  evidenceIds: ["native-event"],
  ...extra,
});
test("supplied schema uses exact Python JSON hash and feature order", () => {
  assert.equal(verifyBehaviorSchema(behaviorFeatureNames, behaviorModel.schemaSha256), behaviorModel.schemaSha256);
  assert.throws(() => verifyBehaviorSchema([...behaviorFeatureNames].reverse(), behaviorModel.schemaSha256));
});
test("five previous observations, ddof=1, Float32 and Sunday=6", () => {
  const history = [1, 2, 3, 4, 5].map((n) => row("2026-11-" + String(n).padStart(2, "0"), n));
  const result = calculateBehaviorFeatures(row("2026-12-06", 8), history);
  assert.equal(result.status, "ready");
  assert.equal(result.historyStatus, "established");
  assert.deepEqual(result.vector.slice(0, 5), [8, 3, Math.fround(Math.sqrt(2.5)), Math.fround(5 / Math.sqrt(2.5)), 0]);
  assert.deepEqual(result.vector.slice(-2), [6, 1]);
  assert.equal(result.vector.length, 17);
});
test("cold history and zero variance match original fillna semantics", () => {
  const current = row("2026-12-06", 100);
  assert.deepEqual(calculateBehaviorFeatures(current, []).vector.slice(0, 5), [100, 0, 0, 0, 1]);
  const history = [1, 2, 3, 4, 5].map((n) => row("2026-11-0" + n, 2));
  assert.deepEqual(calculateBehaviorFeatures(current, history).vector.slice(0, 5), [100, 2, 0, 0, 0]);
});
test("30 observed rows rather than calendar days; excludes current and future", () => {
  const history = Array.from({ length: 40 }, (_, i) =>
    row(new Date(Date.UTC(2026, 0, 1 + i * 3)).toISOString().slice(0, 10), i),
  );
  const result = calculateBehaviorFeatures(row("2026-12-06"), [
    ...history,
    row("2026-12-06", 999),
    row("2026-12-07", 999),
  ]);
  assert.equal(result.historyRows, 30);
  assert.equal(result.vector[1], 24.5);
});
test("scope, identity, duplicate dates and invalid dates fail closed", () => {
  const current = row("2026-12-06");
  for (const extra of [
    { userId: "other" },
    { environmentId: "other" },
    { tenantId: "other" },
    { timezone: "Africa/Cairo" },
  ])
    assert.throws(() => calculateBehaviorFeatures(current, [row("2026-12-01", 1, extra)]));
  assert.throws(() => calculateBehaviorFeatures(current, [row("2026-12-01"), row("2026-12-01")]));
  assert.throws(() => calculateBehaviorFeatures(row("2026-02-30"), []));
});
test("missing coverage is never genuine zero; open/unobserved days are not scored", () => {
  assert.equal(
    calculateBehaviorFeatures(
      row("2026-12-06", 0, {
        coverage: { logon_events: "complete", file_events: "unsupported", device_events: "missing" },
      }),
      [],
    ).status,
    "missing_coverage",
  );
  assert.equal(calculateBehaviorFeatures(row("2026-12-06", 0, { observed: false }), []).status, "unobserved_day");
  assert.equal(calculateBehaviorFeatures(row("2026-12-06", 0, { closed: false }), []).status, "day_not_closed");
  assert.throws(() => calculateBehaviorFeatures(row("2026-12-06", -1), []));
});

test("cold-start vector does not consume unavailable values in fewer than five historical observations", () => {
  const current = {
    tenantId: "t",
    organizationId: "o",
    environmentId: "e",
    userId: "u",
    date: "2026-12-12",
    timezone: "Etc/UTC",
    observed: true,
    closed: true,
    counts: { logon_events: 1, file_events: 2, device_events: 0 },
    coverage: { logon_events: "complete", file_events: "complete", device_events: "complete" },
    endpointIds: ["d"],
    evidenceIds: ["current-source"],
  };
  const partial = {
    ...current,
    date: "2026-12-11",
    counts: { logon_events: null, file_events: null, device_events: null },
    coverage: { logon_events: "partial", file_events: "partial", device_events: "partial" },
    evidenceIds: ["startup-source"],
  };
  const cold = calculateBehaviorFeatures(current, [partial]);
  assert.equal(cold.status, "ready");
  assert.equal(cold.historyRows, 1);
  assert.equal(cold.historyCoverageGaps.length, 3);
  assert.deepEqual(cold.vector, calculateBehaviorFeatures(current, []).vector);
  const missingCurrent = {
    ...current,
    counts: { ...current.counts, file_events: null },
    coverage: { ...current.coverage, file_events: "partial" },
  };
  assert.equal(calculateBehaviorFeatures(missingCurrent, [partial]).status, "missing_coverage");
  const five = Array.from({ length: 5 }, (_, i) => ({ ...partial, date: "2026-12-" + String(i + 1).padStart(2, "0") }));
  assert.equal(calculateBehaviorFeatures(current, five).status, "missing_coverage");
});
