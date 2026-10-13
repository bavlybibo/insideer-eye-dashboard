import assert from "node:assert/strict";
import test from "node:test";

import { remediationInventoryVerificationTruth } from "../../src/domain/truth/execution-outcome.ts";
import {
  telemetryProcessingClaimEligible, telemetryProcessingIsTerminal, telemetryProcessingTokenOwnsAttempt,
} from "../../src/domain/truth/telemetry-processing.ts";

test("Phase 0B.1 terminal telemetry truth is monotonic", () => {
  assert.equal(telemetryProcessingIsTerminal("processed"), true);
  assert.equal(telemetryProcessingIsTerminal("permanent_rejection"), true);
  assert.equal(telemetryProcessingClaimEligible({ state: "processed" }), false);
  assert.equal(telemetryProcessingClaimEligible({ state: "permanent_rejection" }), false);
});

test("Phase 0B.1 only expired processing ownership is reclaimable", () => {
  const nowMs = Date.parse("2026-09-10T20:00:00.000Z");
  assert.equal(telemetryProcessingClaimEligible({ state: "processing", processingLeaseUntil: "2026-09-10T20:00:01.000Z", nowMs }), false);
  assert.equal(telemetryProcessingClaimEligible({ state: "processing", processingLeaseUntil: "2026-09-10T19:59:59.000Z", nowMs }), true);
  assert.equal(telemetryProcessingClaimEligible({ state: "processing", nowMs }), true);
});

test("Phase 0B.1 stale owner cannot finalize a newer attempt", () => {
  assert.equal(telemetryProcessingTokenOwnsAttempt("processing", "new-token", "old-token"), false);
  assert.equal(telemetryProcessingTokenOwnsAttempt("processed", "old-token", "old-token"), false);
  assert.equal(telemetryProcessingTokenOwnsAttempt("processing", "new-token", "new-token"), true);
});

test("Phase 0B.1 remediation requires execution-complete evidence before freshness", () => {
  const truth = remediationInventoryVerificationTruth({
    observedAt: "2026-09-10T20:05:00.000Z", observedVersion: "2.0.0", targetVersion: "2.0.0", rebootRequired: false,
  });
  assert.equal(truth.verified, false);
  assert.equal(truth.hasExecutionEvidence, false);
  assert.equal(truth.reason, "execution_evidence_required");
});

test("Phase 0B.1 fresh post-execution exact state can verify", () => {
  const truth = remediationInventoryVerificationTruth({
    verificationBoundary: "2026-09-10T20:00:00.000Z", observedAt: "2026-09-10T20:05:00.000Z",
    observedVersion: "2.0.0", targetVersion: "2.0.0", rebootRequired: false,
  });
  assert.equal(truth.verified, true);
});
