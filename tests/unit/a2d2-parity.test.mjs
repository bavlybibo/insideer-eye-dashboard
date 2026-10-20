import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import { deriveRestartReconnectProof } from "../../src/services/agent-control-plane/command-restart-verification.ts";

test("A2D2 matrix covers the complete catalogs and required parity concepts", () => {
  const matrix = JSON.parse(fs.readFileSync("contracts/agent-dashboard-feature-parity-v1.json", "utf8"));
  const required = [
    "feature_id",
    "domain",
    "agent_implemented",
    "agent_source_owner",
    "agent_capability_id",
    "agent_advertised",
    "protocol_contract",
    "ingestion_supported",
    "persistence_supported",
    "api_supported",
    "dashboard_model_supported",
    "dashboard_surface",
    "dashboard_control_available",
    "dashboard_result_visible",
    "receipt_visible",
    "verification_visible",
    "required_permission",
    "policy_gate",
    "privacy_boundary",
    "live_proof_state",
    "status",
    "gap",
    "recommended_owner",
  ];
  assert.equal(matrix.features.length, 86);
  assert.equal(new Set(matrix.features.map((feature) => feature.feature_id)).size, 86);
  for (const feature of matrix.features)
    for (const field of required) assert.ok(field in feature, `${feature.feature_id}.${field}`);
  assert.equal(matrix.features.filter((feature) => feature.feature_id.startsWith("sensor.")).length, 11);
  assert.equal(matrix.features.filter((feature) => feature.feature_id.startsWith("command.")).length, 23);
  assert.equal(matrix.features.filter((feature) => feature.feature_id.startsWith("provider.")).length, 5);
  assert.equal(
    matrix.authority.candidate_core_sha256,
    "7ceab24b6a3d490e5e8d502a4339b66d8ab51286a04ec14dfc2ec714ab2f3221",
  );
  assert.equal(matrix.authority.agent_version, "0.20.0-beta.5");
  const sessionPresence = matrix.features.find((feature) => feature.feature_id === "requirement.user_session_presence");
  assert.equal(sessionPresence?.agent_implemented, true);
  assert.equal(sessionPresence?.status, "READ_ONLY");
});

test("A2D2 P0 and P1 surfaces remain wired to source authority", () => {
  const fleet = fs.readFileSync("src/features/agents/components/agent-fleet-capabilities.ts", "utf8");
  const observation = fs.readFileSync("src/components/operational/endpoint-control-observation-query.tsx", "utf8");
  const detail = fs.readFileSync("src/components/operational/endpoint-control-details.tsx", "utf8");
  const registry = fs.readFileSync("src/components/operational/endpoint-control-registry-panel.tsx", "utf8");
  const activity = fs.readFileSync("src/features/agents/components/agent-detail-shared.tsx", "utf8");
  const actionRail = fs.readFileSync("src/components/operational/endpoint-action-rail.tsx", "utf8");
  const commandFeedback = fs.readFileSync("src/components/operational/endpoint-command-feedback.tsx", "utf8");
  const visualFixtures = fs.readFileSync("tools/visual-qa/fixtures.mjs", "utf8");
  const agentDetailPage = fs.readFileSync("src/app/(platform)/agents/[agentId]/page.tsx", "utf8");
  const agentDetailWorkspace = fs.readFileSync("src/features/agents/components/agent-detail-workspace.tsx", "utf8");
  const agentOverview = fs.readFileSync("src/features/agents/components/agent-detail-overview-sensors.tsx", "utf8");

  for (const sensor of [
    "health",
    "process_activity",
    "registry_activity",
    "data_movement",
    "network_attribution",
    "usb_port_monitoring",
    "foreground_activity",
    "clipboard_activity",
    "removable_transfer_correlation",
    "safe_commands",
  ]) {
    assert.match(fleet, new RegExp(`"${sensor}"`));
  }
  assert.match(observation, /\| "registry"/);
  assert.match(detail, /id: "registry"/);
  assert.match(registry, /registryOperation/);
  assert.match(registry, /Raw key paths and arbitrary registry values are not collected/);
  assert.match(activity, /event\.eventType === "registry_persistence_change"/);
  assert.match(activity, /foreground_application_changed/);
  assert.match(commandFeedback, /Execution receipt/);
  assert.match(commandFeedback, /Immutable command transitions/);
  assert.match(commandFeedback, /Post-restart heartbeat/);
  assert.match(actionRail, /loadLatestCommand/);
  assert.match(actionRail, /encodeURIComponent\(latest\.id\)/);
  for (const sensor of [
    "registry_activity",
    "foreground_activity",
    "clipboard_activity",
    "removable_transfer_correlation",
  ]) {
    assert.match(visualFixtures, new RegExp(`"${sensor}"`));
  }
  for (const eventType of [
    "registry_persistence_change",
    "foreground_application_changed",
    "clipboard_activity",
    "removable_storage_connected",
  ]) {
    assert.match(visualFixtures, new RegExp(`"${eventType}"`));
  }
  assert.match(visualFixtures, /exact_target_verified/);
  assert.match(visualFixtures, /immutable command transition/);
  assert.match(agentDetailPage, /searchParams: Promise<\{ tab\?: string \}>/);
  assert.match(agentDetailWorkspace, /useState<DetailTab>\(initialTab\)/);
  assert.match(agentOverview, /\?tab=commands#agent-command-workspace/);
});

function command(overrides = {}) {
  return {
    id: "command-restart",
    commandType: "restart_agent",
    state: "completed",
    createdAt: "2026-10-02T10:00:00.000Z",
    completedAt: "2026-10-02T10:01:00.000Z",
    ...overrides,
  };
}

function heartbeat(id, receivedAt, restartCount) {
  return { id, receivedAt, agent: { restartCount } };
}

test("restart proof requires a later heartbeat and a higher durable restart counter", () => {
  const proof = deriveRestartReconnectProof(command(), [
    heartbeat("before", "2026-10-02T09:59:00.000Z", 4),
    heartbeat("later-same-process", "2026-10-02T10:01:15.000Z", 4),
    heartbeat("returned", "2026-10-02T10:02:00.000Z", 5),
  ]);
  assert.equal(proof?.state, "verified");
  assert.equal(proof?.heartbeatId, "returned");
  assert.equal(proof?.baselineRestartCount, 4);
  assert.equal(proof?.observedRestartCount, 5);

  const pending = deriveRestartReconnectProof(command(), [
    heartbeat("before", "2026-10-02T09:59:00.000Z", 4),
    heartbeat("later-same-process", "2026-10-02T10:01:15.000Z", 4),
  ]);
  assert.equal(pending?.state, "pending");
});
