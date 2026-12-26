import test from "node:test";
import assert from "node:assert/strict";
import { summarizeReportedSensors } from "../../src/features/agents/components/agent-fleet-capabilities.ts";

test("Linux unsupported registry does not become a missing Windows capability or active coverage", () => {
  const summary = summarizeReportedSensors({
    capabilities: ["safe_commands"],
    sensorStates: [
      { id: "registry_activity", supported: false, state: "not_supported" },
      { id: "process_activity", supported: true, state: "active" },
    ],
  });
  assert.equal(summary.active, 1);
  assert.equal(summary.supported, 1);
  assert.equal(summary.unsupported, 1);
  assert.equal(summary.commandsAdvertised, true);
  assert.equal(summary.needsAttention, false);
});
test("advertisement without actual sensor evidence never implies active or complete collection", () => {
  const summary = summarizeReportedSensors({ capabilities: ["health", "process_activity"] });
  assert.equal(summary.active, 0);
  assert.equal(summary.supported, 0);
  assert.equal(summary.unsupported, 0);
  assert(summary.unknown > 0);
  assert.equal(summary.commandsAdvertised, false);
});
test("contradictory unsupported/active reports fail closed and degraded supported reports need review", () => {
  const summary = summarizeReportedSensors({
    sensorStates: [
      { id: "registry_activity", supported: false, state: "active" },
      { id: "network_attribution", supported: true, state: "degraded" },
    ],
  });
  assert.equal(summary.active, 0);
  assert.equal(summary.supported, 1);
  assert.equal(summary.unsupported, 1);
  assert.equal(summary.needsAttention, true);
});

test("the fleet includes session presence in the same eleven-provider matrix as endpoint detail", () => {
  const summary = summarizeReportedSensors({
    sensorStates: [
      { id: "health", supported: true, state: "active" },
      { id: "session_presence", supported: true, state: "degraded" },
    ],
  });
  assert.equal(summary.active, 1);
  assert.equal(summary.supported, 2);
  assert.equal(summary.unknown, 9);
  assert.equal(summary.needsAttention, true);
});
