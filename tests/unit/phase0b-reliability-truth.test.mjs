import assert from "node:assert/strict";
import test from "node:test";

import { connectorCheckpoint, sameOriginContinuationUrl } from "../../src/domain/truth/data-fabric-continuation.ts";
import { remediationInventoryVerificationTruth } from "../../src/domain/truth/execution-outcome.ts";
import { telemetryRecoveryDelayMs } from "../../src/domain/truth/telemetry-processing.ts";
import { isWellFormedUnsupportedTelemetryEventSchemaVersion, isSupportedTelemetryEventSchemaVersion } from "../../src/types/telemetry-contract.ts";

test("Phase 0B telemetry recovery backoff is bounded and processing leases age out", () => {
  assert.equal(telemetryRecoveryDelayMs("pending", 0), 0);
  assert.equal(telemetryRecoveryDelayMs("legacy_unknown", 0), 0);
  assert.equal(telemetryRecoveryDelayMs("processing", 1), 300_000);
  assert.equal(telemetryRecoveryDelayMs("retryable_failure", 1), 15_000);
  assert.equal(telemetryRecoveryDelayMs("retryable_failure", 99), 900_000);
});

test("Phase 0B stale pre-action inventory can never verify remediation", () => {
  const truth = remediationInventoryVerificationTruth({
    verificationBoundary: "2026-09-10T10:10:00.000Z",
    observedAt: "2026-09-10T10:09:59.000Z",
    observedVersion: "2.0.0",
    targetVersion: "2.0.0",
    rebootRequired: false,
  });
  assert.equal(truth.verified, false);
  assert.equal(truth.reason, "fresh_observation_required");
});

test("Phase 0B fresh exact postcondition verifies only after reboot is clear", () => {
  const base = {
    verificationBoundary: "2026-09-10T10:10:00.000Z",
    observedAt: "2026-09-10T10:11:00.000Z",
    observedVersion: "2.0.0",
    targetVersion: "2.0.0",
  };
  assert.equal(remediationInventoryVerificationTruth({ ...base, rebootRequired: false }).verified, true);
  assert.equal(remediationInventoryVerificationTruth({ ...base, rebootRequired: true }).reason, "reboot_pending");
});

test("Phase 0B connector cursor returns only a delay; PostgreSQL owns absolute schedule time", () => {
  const partial = connectorCheckpoint({ cursor: "next", eventCount: 100, scheduleMinutes: 15 });
  assert.equal(partial.complete, false);
  assert.equal(partial.markSuccess, false);
  assert.equal(partial.nextSyncDelayMs, 1_000);
  assert.equal("nextSyncAt" in partial, false);
  assert.equal("lastSuccessAt" in partial, false);

  const complete = connectorCheckpoint({ eventCount: 5, scheduleMinutes: 15 });
  assert.equal(complete.complete, true);
  assert.equal(complete.markSuccess, true);
  assert.equal(complete.nextSyncDelayMs, 15 * 60_000);
});

test("Phase 0B provider next-link cannot escape the configured origin", () => {
  assert.equal(
    sameOriginContinuationUrl("https://graph.example/v1.0/", "/v1.0/audit?page=2", "audit?page=1"),
    "https://graph.example/v1.0/audit?page=2",
  );
  assert.throws(
    () => sameOriginContinuationUrl("https://graph.example/v1.0/", "https://evil.example/steal", "audit?page=1"),
    /changed origin/,
  );
});


test("Phase 0B unsupported well-formed telemetry schema stays retry-safe", () => {
  assert.equal(isSupportedTelemetryEventSchemaVersion("1.1"), true);
  assert.equal(isSupportedTelemetryEventSchemaVersion("2.0"), true);
  assert.equal(isWellFormedUnsupportedTelemetryEventSchemaVersion("3.0"), true);
  assert.equal(isWellFormedUnsupportedTelemetryEventSchemaVersion("0.9"), true);
  assert.equal(isWellFormedUnsupportedTelemetryEventSchemaVersion("garbage"), false);
  assert.equal(isWellFormedUnsupportedTelemetryEventSchemaVersion(undefined), false);
});
