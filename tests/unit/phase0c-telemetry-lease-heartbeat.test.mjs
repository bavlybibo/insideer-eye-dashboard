import assert from "node:assert/strict";
import test from "node:test";

import { runRecoverableTelemetryProcessing } from "../../src/domain/truth/telemetry-processing.ts";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function input(overrides = {}) {
  const log = [];
  let renewals = 0;
  return {
    log,
    get renewals() { return renewals; },
    value: {
      claimProcessing: async () => true,
      renewProcessing: async () => { renewals += 1; return true; },
      heartbeatIntervalMs: 10,
      evaluateDetections: () => ["d1"],
      persistDetection: async () => { log.push("detection"); },
      calculateRisk: () => ({ score: 1 }),
      persistRisk: async () => { log.push("risk"); },
      createIncident: async () => { log.push("incident"); return { id: "i1" }; },
      auditSuccess: async () => { log.push("audit"); },
      markProcessed: async () => { log.push("processed"); return true; },
      markRetryableFailure: async () => { log.push("retryable"); return true; },
      ...overrides,
    },
  };
}

test("Phase 0C heartbeat renews ownership during a long downstream operation", async () => {
  const h = input({ persistDetection: async () => { h.log.push("detection-start"); await sleep(45); h.log.push("detection-end"); } });
  const result = await runRecoverableTelemetryProcessing(h.value);
  assert.equal(result.owned, true);
  assert.ok(h.renewals >= 3, `expected periodic renewals, got ${h.renewals}`);
  assert.ok(h.log.includes("processed"));
});

test("Phase 0C lost heartbeat ownership stops new downstream stages", async () => {
  let renewals = 0;
  const h = input({
    renewProcessing: async () => { renewals += 1; return renewals < 3; },
    persistDetection: async () => { h.log.push("detection-start"); await sleep(35); h.log.push("detection-end"); },
  });
  await assert.rejects(runRecoverableTelemetryProcessing(h.value), /ownership was lost/);
  assert.ok(h.log.includes("detection-end"));
  assert.equal(h.log.includes("risk"), false, "no new downstream stage may start after ownership is lost");
  assert.ok(h.log.includes("retryable"));
});
