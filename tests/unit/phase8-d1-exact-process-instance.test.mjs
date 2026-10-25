import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import {
  exactProcessInstanceCompatibility,
  exactProcessInstanceResultMatchesTarget,
  exactProcessInstanceTargetFromObservation,
  exactProcessInstanceTargetSummary,
  isExactProcessInstanceTarget,
} from "../../src/lib/agents/exact-process-instance.ts";

const exactCapabilities = [
  "safe_commands",
  "typed_containment_commands",
  "response_center",
  "process_tree_response",
  "realtime_command_wait_v1",
];

test("terminate_process parameters reject PID-only and extra-field requests", () => {
  assert.equal(isExactProcessInstanceTarget({ pid: 4321 }), false);
  assert.equal(isExactProcessInstanceTarget({ pid: 4321, startedAtEpochSeconds: 1_800_000_000, force: true }), false);
  assert.equal(isExactProcessInstanceTarget({ pid: 4, startedAtEpochSeconds: 1_800_000_000 }), false);
  assert.equal(isExactProcessInstanceTarget({ pid: 4321, startedAtEpochSeconds: 0 }), false);
  assert.equal(isExactProcessInstanceTarget({ pid: 4321, startedAtEpochSeconds: 1_800_000_000 }), true);
});

test("command targets can only be built from an Agent-observed exact process instance", () => {
  const processes = [{ pid: 4321, startedAtEpochSeconds: 1_800_000_000 }, { pid: 9876 }];
  assert.deepEqual(exactProcessInstanceTargetFromObservation(processes, 4321), {
    pid: 4321,
    startedAtEpochSeconds: 1_800_000_000,
  });
  assert.equal(exactProcessInstanceTargetFromObservation(processes, 9876), undefined);
  assert.equal(exactProcessInstanceTargetFromObservation(processes, 5555), undefined);
});

test("only capability sets advertising the exact response contract are compatible", () => {
  assert.equal(exactProcessInstanceCompatibility(exactCapabilities).compatible, true);
  const olderAgent = exactProcessInstanceCompatibility(
    exactCapabilities.filter((item) => item !== "realtime_command_wait_v1"),
  );
  assert.equal(olderAgent.compatible, false);
  assert.deepEqual(olderAgent.missingCapabilities, ["realtime_command_wait_v1"]);
  assert.match(olderAgent.reason, /does not advertise the required response contract/);
  const missingContract = exactProcessInstanceCompatibility(
    exactCapabilities.filter((item) => item !== "process_tree_response"),
  );
  assert.equal(missingContract.compatible, false);
  assert.deepEqual(missingContract.missingCapabilities, ["process_tree_response"]);
});

test("terminate_process verification rejects PID or start-time target mismatch", () => {
  const requested = { pid: 4321, startedAtEpochSeconds: 1_800_000_000 };
  const validDetails = {
    pid: 4321,
    startedAtEpochSeconds: 1_800_000_000,
    processName: "example.exe",
    providerVerifiedExited: true,
  };
  assert.equal(exactProcessInstanceResultMatchesTarget(requested, validDetails), true);
  assert.equal(exactProcessInstanceResultMatchesTarget(requested, { ...validDetails, pid: 4322 }), false);
  assert.equal(
    exactProcessInstanceResultMatchesTarget(requested, { ...validDetails, startedAtEpochSeconds: 1_800_000_001 }),
    false,
  );
  assert.equal(
    exactProcessInstanceResultMatchesTarget(requested, { ...validDetails, providerVerifiedExited: false }),
    false,
  );
  assert.equal(exactProcessInstanceTargetSummary(requested), "PID 4321 / start 1800000000");
  assert.match(exactProcessInstanceTargetSummary({ pid: 4321 }), /Exact target unavailable/);
});

test("D1 contract is wired through schema, server, UI, capability and receipt boundaries", () => {
  const schema = [
    fs.readFileSync("src/schemas/agent-control-plane.schema.ts", "utf8"),
    fs.readFileSync("src/schemas/agent-command-create.schema.ts", "utf8"),
  ].join("\n");
  const commandCreateService = fs.readFileSync("src/services/agent-control-plane/command-create.service.ts", "utf8");
  const verification = fs.readFileSync("src/services/agent-control-plane/command-verification.ts", "utf8");
  const capabilities = fs.readFileSync("src/lib/agents/capabilities.ts", "utf8");
  const actionRail = fs.readFileSync("src/components/operational/endpoint-action-rail.tsx", "utf8");
  const fleetSchema = fs.readFileSync("src/schemas/soc.schema.ts", "utf8");
  const fleetLauncher = fs.readFileSync("src/features/soc/soc-response-launcher.tsx", "utf8");
  const commandDetail = fs.readFileSync("src/features/agents/components/agent-command-detail-workspace.tsx", "utf8");
  const commandOperations = fs.readFileSync("src/features/agents/components/agent-operations-views.tsx", "utf8");
  const endpointActivity = fs.readFileSync("src/services/endpoint-intelligence/activity.ts", "utf8");
  const legacyResponseSchema = fs.readFileSync("src/schemas/insider-risk.schema.ts", "utf8");
  const legacyResponseService = fs.readFileSync("src/services/insider-risk/response/request.ts", "utf8");

  assert.match(schema, /case "terminate_process":[\s\S]*isExactProcessInstanceTarget\(parameters\)/);
  assert.match(commandCreateService, /Exact process identity unavailable in current Agent-observed telemetry/);
  assert.match(commandCreateService, /exactProcessResponseCompatibility\(agent\)/);
  assert.match(
    commandCreateService,
    /event\.deviceId === agent\.deviceId && event\.truthState === "provider_observed"/,
  );
  assert.match(capabilities, /terminate_process: exactProcessInstanceResponseCapabilities/);
  assert.match(verification, /exactProcessInstanceResultMatchesTarget\(command\.parameters, details\)/);
  assert.match(verification, /result\.receipt\.targetVerified !== true/);
  assert.match(actionRail, /readOnly value=\{exactProcessTarget\?\.startedAtEpochSeconds/);
  assert.doesNotMatch(actionRail, /setStartedAtEpochSeconds/);
  assert.doesNotMatch(actionRail, /if \(!requireStart\) return \{ pid \}/);
  assert.match(fleetSchema, /commandType === "terminate_process"/);
  assert.match(fleetLauncher, /commandType !== "terminate_process"/);
  assert.match(commandDetail, /exactProcessInstanceTargetSummary\(command\.parameters\)/);
  assert.match(commandOperations, /exactProcessInstanceTargetSummary\(command\.parameters\)/);
  assert.match(endpointActivity, /event\.truthState !== "provider_observed"/);
  assert.match(legacyResponseSchema, /value\.type === "terminate_process"/);
  assert.match(legacyResponseService, /input\.type === "terminate_process"/);
});
