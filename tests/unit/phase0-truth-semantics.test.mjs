import assert from "node:assert/strict";
import test from "node:test";

import { endpointExecutionTruth, patchProviderReceiptTruth } from "../../src/domain/truth/execution-outcome.ts";
import { buildHuntingCoverage } from "../../src/domain/truth/hunting-coverage.ts";

test("Phase 0 endpoint provider completion remains verification-pending", () => {
  for (const state of ["verified", "completed"]) {
    const truth = endpointExecutionTruth(state);
    assert.equal(truth.reportedTerminal, true);
    assert.equal(truth.persistedState, "verification_pending");
    assert.equal(truth.executionTruth, "agent_reported");
    assert.equal(truth.verificationState, "pending");
    assert.equal(truth.auditOutcome, "pending");
  }
});

test("Phase 0 patch provider verified receipt cannot create succeeded target", () => {
  const truth = patchProviderReceiptTruth("verified");
  assert.equal(truth.targetState, "verifying");
  assert.equal(truth.attemptState, "verifying");
  assert.equal(truth.finished, true);
  assert.equal(truth.verificationState, "pending");
});

test("Phase 0 failed execution remains an actual failure", () => {
  assert.equal(endpointExecutionTruth("failed").persistedState, "failed");
  assert.equal(endpointExecutionTruth("failed").auditOutcome, "failure");
  assert.equal(patchProviderReceiptTruth("failed").targetState, "failed");
});

test("Phase 0 hunting coverage is partial when retention, source or output is bounded", () => {
  const base = { requestedTimeRangeHours: 24, effectiveTimeRangeHours: 24, recordsExamined: 10, matchingRecordsBeforeResultLimit: 2, returnedRecords: 2, sourceLimit: 3000, sourceTruncated: false, resultLimit: 500, resultTruncated: false };
  assert.equal(buildHuntingCoverage(base).completeness, "complete");
  assert.deepEqual(buildHuntingCoverage({ ...base, requestedTimeRangeHours: 336, effectiveTimeRangeHours: 168 }).reasons, ["retention_window_clipped"]);
  assert.deepEqual(buildHuntingCoverage({ ...base, sourceTruncated: true }).reasons, ["source_row_cap"]);
  assert.deepEqual(buildHuntingCoverage({ ...base, resultTruncated: true }).reasons, ["result_row_cap"]);
});
