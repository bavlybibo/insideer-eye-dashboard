import assert from "node:assert/strict";
import test from "node:test";

import { runRecoverableTelemetryProcessing, telemetryNeedsProcessing } from "../../src/domain/truth/telemetry-processing.ts";

function harness(failAt = "") {
  const log = [];
  const fail = (stage) => { if (failAt === stage) throw new Error(`injected:${stage}`); };
  return {
    log,
    input: {
      claimProcessing: async () => { log.push("processing"); fail("processing"); return true; },
      evaluateDetections: () => { log.push("detect"); fail("detect"); return ["d1"]; },
      persistDetection: async () => { log.push("persist-detection"); fail("persist-detection"); },
      calculateRisk: () => { log.push("risk"); fail("risk"); return { score: 1 }; },
      persistRisk: async () => { log.push("persist-risk"); fail("persist-risk"); },
      createIncident: async () => { log.push("incident"); fail("incident"); return { id: "i1" }; },
      auditSuccess: async () => { log.push("audit"); fail("audit"); },
      markProcessed: async () => { log.push("processed"); fail("processed"); return true; },
      markRetryableFailure: async (cause) => { log.push(`retryable:${cause.message}`); fail("retryable-ledger"); return true; },
    },
  };
}

test("Phase 0 stored duplicate is eligible for recovery until processing is terminal", () => {
  for (const state of [undefined, "pending", "processing", "retryable_failure"]) assert.equal(telemetryNeedsProcessing(state), true);
  assert.equal(telemetryNeedsProcessing("legacy_unknown"), true);
  assert.equal(telemetryNeedsProcessing("processed"), false);
  assert.equal(telemetryNeedsProcessing("permanent_rejection"), false);
});

for (const stage of ["detect", "persist-detection", "risk", "persist-risk", "incident", "audit", "processed"]) {
  test(`Phase 0 failure injection: ${stage} becomes retryable`, async () => {
    const h = harness(stage);
    await assert.rejects(runRecoverableTelemetryProcessing(h.input), new RegExp(`injected:${stage}`));
    assert.ok(h.log.some((entry) => entry.startsWith("retryable:")), h.log.join(","));
    assert.equal(h.log.includes("processed") && stage !== "processed", false, `processing must not reach terminal state after ${stage}`);
  });
}

test("Phase 0 ledger-update failure does not mask original downstream failure", async () => {
  const h = harness("retryable-ledger");
  // Trigger failure in a wrapped callback while separately making the ledger callback throw.
  h.input.evaluateDetections = () => { h.log.push("detect"); throw new Error("original-downstream"); };
  await assert.rejects(runRecoverableTelemetryProcessing(h.input), /original-downstream/);
  assert.ok(h.log.includes("retryable:original-downstream"));
});

test("Phase 0 happy path reaches processed only after all products and audit", async () => {
  const h = harness();
  const result = await runRecoverableTelemetryProcessing(h.input);
  assert.equal(result.owned, true);
  assert.equal(result.detections.length, 1);
  assert.deepEqual(h.log, ["processing", "detect", "persist-detection", "risk", "persist-risk", "incident", "audit", "processed"]);
});


test("Phase 0B.1 an active owner prevents a second downstream attempt", async () => {
  const h = harness();
  h.input.claimProcessing = async () => { h.log.push("processing-denied"); return false; };
  const result = await runRecoverableTelemetryProcessing(h.input);
  assert.equal(result.owned, false);
  assert.deepEqual(h.log, ["processing-denied"]);
});
