import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const readJson = (file) => JSON.parse(readFileSync(path.join(root, file), "utf8"));
const a2d1 = readJson("contracts/agent/a2d1-capability-traceability-v1.json");
const manifest = readJson("contracts/agent/a2d1-capability-manifest.json");
const output = path.join(root, "contracts/agent-dashboard-feature-parity-v1.json");
const liveProofState = "LIVE_UNVERIFIED";

function row(input) {
  return {
    feature_id: input.feature_id,
    domain: input.domain,
    agent_implemented: input.agent_implemented,
    agent_source_owner: input.agent_source_owner,
    agent_capability_id: input.agent_capability_id ?? null,
    agent_advertised: input.agent_advertised,
    protocol_contract: input.protocol_contract,
    ingestion_supported: input.ingestion_supported,
    persistence_supported: input.persistence_supported,
    api_supported: input.api_supported,
    dashboard_model_supported: input.dashboard_model_supported,
    dashboard_surface: input.dashboard_surface,
    dashboard_control_available: input.dashboard_control_available,
    dashboard_result_visible: input.dashboard_result_visible,
    receipt_visible: input.receipt_visible,
    verification_visible: input.verification_visible,
    required_permission: input.required_permission,
    policy_gate: input.policy_gate,
    privacy_boundary: input.privacy_boundary,
    live_proof_state: input.live_proof_state ?? liveProofState,
    status: input.status,
    gap: input.gap,
    recommended_owner: input.recommended_owner,
    priority: input.priority ?? null,
  };
}

const sensorDefinitions = [
  ...a2d1.capabilities.filter((item) => item.class === "sensor"),
  {
    featureId: "session_presence",
    class: "sensor",
    agentSource: "src/session_presence.rs; src/service.rs",
    agentProvider: "Windows SCM session-change signals plus bounded WTS reconciliation",
    collectionMode: "native_event_reconciled",
    coverage: "typed interactive session presence; no content collection",
    policyGate: "capabilities.sessionPresence",
    privacyBoundary: "Session identity and state only; no screen, keystroke, clipboard content, or inferred human activity.",
    dashboardPage: "/endpoint-control?tab=user-context; /agents/[agentId]?tab=sensors",
  },
];

const sensors = sensorDefinitions.map((item) => {
  const merged = { ...a2d1.defaults.sensor, ...item };
  return row({
    feature_id: `sensor.${item.featureId}`,
    domain: "sensor",
    agent_implemented: true,
    agent_source_owner: merged.agentSource,
    agent_capability_id: item.featureId,
    agent_advertised: true,
    protocol_contract: merged.wireSchema,
    ingestion_supported: true,
    persistence_supported: true,
    api_supported: true,
    dashboard_model_supported: true,
    dashboard_surface: item.featureId === "registry_activity" ? "/endpoint-control?tab=registry; /agents/[agentId]?tab=sensors" : merged.dashboardPage,
    dashboard_control_available: true,
    dashboard_result_visible: true,
    receipt_visible: false,
    verification_visible: true,
    required_permission: "agents.view; policies.view for policy mutation",
    policy_gate: merged.policyGate,
    privacy_boundary: merged.privacyBoundary,
    status: "FULLY_EXPOSED",
    gap: "No source/API/UI parity gap after A2D2; live enrolled-endpoint evidence remains absent.",
    recommended_owner: "Dashboard + Agent control plane",
  });
});

const capabilityRows = a2d1.capabilities.filter((item) => item.class === "capability").map((item) => {
  const merged = { ...a2d1.defaults.capability, ...item };
  const controlled = merged.surfacingDecision === "CONTROLLED_UI";
  return row({
    feature_id: `capability.${item.featureId}`,
    domain: "agent_capability",
    agent_implemented: true,
    agent_source_owner: merged.agentSource ?? "Agent runtime capability owner",
    agent_capability_id: item.featureId,
    agent_advertised: true,
    protocol_contract: merged.wireSchema,
    ingestion_supported: true,
    persistence_supported: true,
    api_supported: true,
    dashboard_model_supported: true,
    dashboard_surface: merged.dashboardPage,
    dashboard_control_available: controlled,
    dashboard_result_visible: true,
    receipt_visible: controlled,
    verification_visible: true,
    required_permission: merged.requiredIamPermission,
    policy_gate: merged.policyGate,
    privacy_boundary: merged.privacyBoundary,
    status: controlled ? "FULLY_EXPOSED" : "READ_ONLY",
    gap: controlled ? "No source/API/UI parity gap; live proof remains absent." : "Observation/posture capability is intentionally read-only at this surface.",
    recommended_owner: controlled ? "Dashboard + Agent control plane" : "Dashboard",
  });
});

const eventRows = a2d1.eventFamilies.map((item) => {
  const partial = ["removable_transfer", "foreground_application_changed", "clipboard_activity"].includes(item.featureId);
  return row({
    feature_id: `event.${item.featureId}`,
    domain: "telemetry",
    agent_implemented: true,
    agent_source_owner: item.agentSource,
    agent_capability_id: item.featureId === "registry_persistence_change" ? "registry_activity" : null,
    agent_advertised: true,
    protocol_contract: item.wireSchema,
    ingestion_supported: true,
    persistence_supported: true,
    api_supported: true,
    dashboard_model_supported: true,
    dashboard_surface: item.featureId === "registry_persistence_change" ? "/endpoint-control?tab=registry" : item.dashboardPage,
    dashboard_control_available: false,
    dashboard_result_visible: true,
    receipt_visible: false,
    verification_visible: true,
    required_permission: "agents.view",
    policy_gate: "Agent policy capability plus provider coverage",
    privacy_boundary: item.privacyBoundary,
    status: partial ? "PARTIAL_BY_DESIGN" : "FULLY_EXPOSED",
    gap: partial ? "Evidence is deliberately bounded and must not be promoted to complete history or exact causality." : "No source/API/UI parity gap after A2D2.",
    recommended_owner: partial ? "Product architecture" : "Dashboard",
  });
});

const commandRows = manifest.safeCommands.map((command) => row({
  feature_id: `command.${command}`,
  domain: "safe_command",
  agent_implemented: true,
  agent_source_owner: "src/models/commands_alerts.rs; src/runtime/commands.rs; src/response",
  agent_capability_id: command,
  agent_advertised: true,
  protocol_contract: "dashboard-command.create.json; command.result.json; execution receipt 1.0",
  ingestion_supported: true,
  persistence_supported: true,
  api_supported: true,
  dashboard_model_supported: true,
  dashboard_surface: command === "restart_agent" || ["collect_snapshot", "refresh_policy", "flush_event_queue", "run_connection_test"].includes(command)
    ? "/agents/[agentId]?tab=commands; /endpoint-control"
    : "/endpoint-control; domain response surfaces",
  dashboard_control_available: true,
  dashboard_result_visible: true,
  receipt_visible: true,
  verification_visible: true,
  required_permission: "agents.command.create; agents.command.view; agents.manage for approval",
  policy_gate: "command allowlist, capability, local provider, freshness, approval, exact target where required",
  privacy_boundary: "Typed parameters and bounded result fields only; arbitrary shell is prohibited.",
  status: "FULLY_EXPOSED",
  gap: command === "restart_agent"
    ? "A2D2 derives post-command reconnect proof from a later append-only heartbeat; live execution remains unverified."
    : "No source/API/UI parity gap after A2D2; live execution remains unverified.",
  recommended_owner: "Dashboard + Agent control plane",
}));

const providerRows = a2d1.remoteSupportProviderCapabilities.map((item) => row({
  feature_id: `provider.${item.featureId}`,
  domain: "remote_support",
  agent_implemented: true,
  agent_source_owner: item.agentSource,
  agent_capability_id: item.featureId,
  agent_advertised: false,
  protocol_contract: "remote-support provider capability and receipt contracts",
  ingestion_supported: true,
  persistence_supported: true,
  api_supported: true,
  dashboard_model_supported: true,
  dashboard_surface: item.dashboardPage,
  dashboard_control_available: true,
  dashboard_result_visible: true,
  receipt_visible: true,
  verification_visible: true,
  required_permission: item.requiredIamPermission,
  policy_gate: item.domainPolicyGate,
  privacy_boundary: "Attended consent, scoped media authority, expiry and revocation; enrollment does not imply provider authority.",
  status: "FULLY_EXPOSED",
  gap: "No attended provider session was available for live E2E proof.",
  recommended_owner: "Remote support provider + Dashboard",
}));

const requirementRows = [
  row({ feature_id: "requirement.current_process_inventory", domain: "process", agent_implemented: true, agent_source_owner: "src/sensors/parts/process_activity.rs", agent_capability_id: "process_activity", agent_advertised: true, protocol_contract: "normalized-event-v2", ingestion_supported: true, persistence_supported: true, api_supported: true, dashboard_model_supported: true, dashboard_surface: "/endpoint-control?tab=processes", dashboard_control_available: true, dashboard_result_visible: true, receipt_visible: true, verification_visible: true, required_permission: "agents.view; agents.command.create", policy_gate: "process_activity plus exact-instance response gates", privacy_boundary: "Bounded current reconciliation; no complete instantaneous inventory claim.", status: "FULLY_EXPOSED", gap: "None beyond live proof.", recommended_owner: "Dashboard + Agent" }),
  row({ feature_id: "requirement.user_session_presence", domain: "user_context", agent_implemented: true, agent_source_owner: "src/session_presence.rs; src/service.rs", agent_capability_id: "session_presence", agent_advertised: true, protocol_contract: "session-presence-v1; heartbeat 1.3", ingestion_supported: true, persistence_supported: true, api_supported: true, dashboard_model_supported: true, dashboard_surface: "/endpoint-control?tab=user-context; /agents/[agentId]?tab=sensors", dashboard_control_available: false, dashboard_result_visible: true, receipt_visible: false, verification_visible: true, required_permission: "agents.view", policy_gate: "capabilities.sessionPresence plus provider coverage", privacy_boundary: "Typed session identity and state only; no screen, keystroke, clipboard content, or inferred human activity.", status: "READ_ONLY", gap: "No source/API/UI parity gap; current beta.5 Windows-native requalification remains pending a safe host.", recommended_owner: "Dashboard + Agent", priority: null }),
  row({ feature_id: "requirement.application_usage_history", domain: "user_context", agent_implemented: true, agent_source_owner: "src/sensors/parts/user_context.rs; process activity", agent_capability_id: "foreground_activity", agent_advertised: true, protocol_contract: "foreground_application_changed and process lifecycle", ingestion_supported: true, persistence_supported: true, api_supported: true, dashboard_model_supported: true, dashboard_surface: "/endpoint-control?tab=user-context; /users/[userId]", dashboard_control_available: false, dashboard_result_visible: true, receipt_visible: false, verification_visible: true, required_permission: "agents.view; users.view", policy_gate: "foregroundActivity", privacy_boundary: "Bounded observed samples only; no title, URL, document, typed text, or complete history.", status: "PARTIAL_BY_DESIGN", gap: "Cannot truthfully answer complete application usage.", recommended_owner: "Product architecture", priority: "P3" }),
  row({ feature_id: "requirement.exact_file_copy_lineage", domain: "file_movement", agent_implemented: false, agent_source_owner: "No canonical Agent owner", agent_capability_id: null, agent_advertised: false, protocol_contract: "None", ingestion_supported: false, persistence_supported: false, api_supported: false, dashboard_model_supported: false, dashboard_surface: "Explicitly described as unavailable in USB & transfers", dashboard_control_available: false, dashboard_result_visible: false, receipt_visible: false, verification_visible: false, required_permission: "agents.view", policy_gate: "Future privacy-approved file lineage policy", privacy_boundary: "Would require typed source/destination identities and path disclosure mode.", live_proof_state: "NOT_SUPPORTED", status: "NOT_SUPPORTED", gap: "P2: no authoritative source -> operation -> destination event.", recommended_owner: "Next Agent milestone", priority: "P2" }),
  row({ feature_id: "requirement.human_copy_paste", domain: "clipboard", agent_implemented: false, agent_source_owner: "Intentionally absent", agent_capability_id: "clipboard_activity", agent_advertised: false, protocol_contract: "Clipboard metadata-only contract", ingestion_supported: false, persistence_supported: false, api_supported: false, dashboard_model_supported: false, dashboard_surface: "Explicit metadata-only boundary", dashboard_control_available: false, dashboard_result_visible: false, receipt_visible: false, verification_visible: false, required_permission: "agents.view", policy_gate: "Separate future privacy approval required", privacy_boundary: "Clipboard content and human causality are not collected.", live_proof_state: "NOT_SUPPORTED", status: "NOT_SUPPORTED", gap: "P3: current telemetry cannot prove copied content, person, or destination.", recommended_owner: "Privacy architecture", priority: "P3" }),
  row({ feature_id: "requirement.agent_management_metadata", domain: "fleet", agent_implemented: false, agent_source_owner: "No server-owned metadata aggregate", agent_capability_id: null, agent_advertised: false, protocol_contract: "None", ingestion_supported: false, persistence_supported: false, api_supported: false, dashboard_model_supported: false, dashboard_surface: "/agents shows immutable identity and enrollment-owned fields read-only", dashboard_control_available: false, dashboard_result_visible: false, receipt_visible: false, verification_visible: false, required_permission: "Future agents.metadata.manage", policy_gate: "Future server metadata policy", privacy_boundary: "Must remain separate from immutable Agent/device/credential identity.", live_proof_state: "NOT_SUPPORTED", status: "NOT_SUPPORTED", gap: "P2: display name, alias, tags, notes, business owner and criticality model/API/audit are absent.", recommended_owner: "Next server metadata milestone", priority: "P2" }),
  row({ feature_id: "requirement.agent_service_stop_start", domain: "agent_lifecycle", agent_implemented: false, agent_source_owner: "Intentionally absent", agent_capability_id: null, agent_advertised: false, protocol_contract: "None", ingestion_supported: false, persistence_supported: false, api_supported: false, dashboard_model_supported: false, dashboard_surface: "Not rendered", dashboard_control_available: false, dashboard_result_visible: false, receipt_visible: false, verification_visible: false, required_permission: "Not defined", policy_gate: "Not defined", privacy_boundary: "Stopping the service can intentionally destroy reachability.", live_proof_state: "NOT_SUPPORTED", status: "NOT_SUPPORTED", gap: "P2/P3: use restart, credential revoke, decommission or uninstall according to actual lifecycle semantics.", recommended_owner: "Agent architecture", priority: "P3" }),
  row({ feature_id: "requirement.bulk_high_impact_response", domain: "fleet", agent_implemented: false, agent_source_owner: "No bulk command authority", agent_capability_id: null, agent_advertised: false, protocol_contract: "Individual typed commands only", ingestion_supported: false, persistence_supported: false, api_supported: false, dashboard_model_supported: false, dashboard_surface: "Not rendered", dashboard_control_available: false, dashboard_result_visible: false, receipt_visible: false, verification_visible: false, required_permission: "Not defined", policy_gate: "Individual governance only", privacy_boundary: "High-impact operations remain individually reviewed.", live_proof_state: "NOT_SUPPORTED", status: "NOT_SUPPORTED", gap: "P3: no explicit safe bulk semantics.", recommended_owner: "Response architecture", priority: "P3" }),
];

const features = [...sensors, ...capabilityRows, ...eventRows, ...commandRows, ...providerRows, ...requirementRows];
const statusCounts = Object.fromEntries([...new Set(features.map((item) => item.status))].sort().map((status) => [status, features.filter((item) => item.status === status).length]));
const matrix = {
  schema_version: "agent-dashboard-feature-parity-v1",
  matrix_id: "A2D2",
  generated_at: "2026-10-02T00:00:00.000Z",
  authority: {
    agent_version: "0.20.0-beta.5",
    source_commit: "c249e0c26bd844fe71469cbe8d5771584cd7e6b4",
    inherited_candidate: "RC19-7R8-H6",
    candidate_core_sha256: "7ceab24b6a3d490e5e8d502a4339b66d8ab51286a04ec14dfc2ec714ab2f3221",
    exact_h13_package_sha256: "34bb06d561d7ef5482542748fbf7b1524ea7da53918d969a1522a163c01846af",
    contract_authority_version: "1.4",
    contract_authority_bundle_sha256: manifest.authority.bundleSha256,
    dashboard_version: "0.63.3-r13.5-product-language-states",
    agent_source_hashes: {
      "src/sensors/catalog.rs": "59051b437c2c2f3f9176a2c206ea193ecc1057b430cc4554ca7ba8d7454c8579",
      "src/models/commands_alerts.rs": "a81a92fb43299094da7582ca5fe4fb2dac5cfe3c9014122e22eb3d21d43fbd1a",
      "src/runtime/enrollment.rs": "4b6fc8f8009ad90ec885e05167ce07593230eac59bded5592d69bc5802257edd",
      "src/models/employee_support.rs": "83ee15d6935af917102f445241c2f1d612d65a670dcd3ff45009da5ad0dc9ea0"
    }
  },
  proof_semantics: {
    implementation: "Source/contract/API/persistence and Dashboard chain is present.",
    exposure: "An operator can discover the truthful state or governed control and inspect its result.",
    live_proof: "A disposable enrolled H13 endpoint produced retained telemetry/command/provider evidence. No such endpoint was available for A2D2."
  },
  status_taxonomy: ["FULLY_EXPOSED", "PARTIAL_UI", "BACKEND_ONLY", "AGENT_ONLY", "DASHBOARD_ONLY", "CONTRACT_ONLY", "READ_ONLY", "CONTROL_NOT_EXPOSED", "RESULT_NOT_EXPOSED", "VERIFICATION_MISSING", "LIVE_UNVERIFIED", "NOT_SUPPORTED", "BLOCKED", "PARTIAL_BY_DESIGN"],
  totals: {
    features: features.length,
    status_counts: statusCounts,
    live_unverified: features.filter((item) => item.live_proof_state === "LIVE_UNVERIFIED").length,
    not_supported: features.filter((item) => item.live_proof_state === "NOT_SUPPORTED").length,
  },
  features,
};

const serialized = `${JSON.stringify(matrix, null, 2)}\n`;
if (process.argv.includes("--check")) {
  const current = readFileSync(output, "utf8");
  if (current !== serialized) {
    console.error("A2D2 feature matrix is stale. Run node tools/a2d2-feature-parity-matrix.mjs.");
    process.exit(1);
  }
  const ids = features.map((item) => item.feature_id);
  if (new Set(ids).size !== ids.length) throw new Error("A2D2 feature IDs must be unique.");
  const required = ["feature_id", "domain", "agent_implemented", "agent_source_owner", "agent_capability_id", "agent_advertised", "protocol_contract", "ingestion_supported", "persistence_supported", "api_supported", "dashboard_model_supported", "dashboard_surface", "dashboard_control_available", "dashboard_result_visible", "receipt_visible", "verification_visible", "required_permission", "policy_gate", "privacy_boundary", "live_proof_state", "status", "gap", "recommended_owner"];
  for (const feature of features) for (const field of required) if (!(field in feature)) throw new Error(`${feature.feature_id} is missing ${field}.`);
  const sourceChecks = [];
  const agentRoot = process.env.A2D2_AGENT_ROOT;
  if (agentRoot) {
    for (const [relativePath, expected] of Object.entries(matrix.authority.agent_source_hashes)) {
      const sourcePath = path.join(agentRoot, relativePath);
      const actual = existsSync(sourcePath)
        ? createHash("sha256").update(readFileSync(sourcePath)).digest("hex")
        : "missing";
      sourceChecks.push({ path: relativePath, expected, actual, pass: actual === expected });
    }
    if (sourceChecks.some((check) => !check.pass)) throw new Error("Immutable H6 source hashes do not match A2D2 authority.");
  } else if (process.env.A2D2_REQUIRE_AGENT_SOURCE === "1") {
    throw new Error("A2D2_AGENT_ROOT is required for immutable Agent source convergence.");
  }
  console.log(JSON.stringify({ audit: "A2D2 feature parity matrix", features: features.length, statusCounts, liveUnverified: matrix.totals.live_unverified, agentSource: sourceChecks.length ? sourceChecks : "checked-in authority", result: "PASS" }, null, 2));
} else {
  writeFileSync(output, serialized);
  console.log(`Wrote ${path.relative(root, output)} (${features.length} features, sha256 ${createHash("sha256").update(serialized).digest("hex")}).`);
}
