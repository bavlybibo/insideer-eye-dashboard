import { readFile, access } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const failures = [];
const passes = [];

async function text(relative) {
  return readFile(join(root, relative), "utf8");
}

async function exists(relative) {
  try { await access(join(root, relative)); return true; } catch { return false; }
}

function check(label, condition, detail = "") {
  if (condition) passes.push(label);
  else failures.push(`${label}${detail ? ` — ${detail}` : ""}`);
}

const expectedCapabilities = [
  "health", "process_activity", "data_movement", "network_attribution",
  "usb_port_monitoring", "foreground_activity", "clipboard_activity",
  "removable_transfer_correlation", "typed_containment_commands", "response_center",
  "process_tree_response", "file_quarantine", "hash_indicator_response",
  "selective_program_isolation", "forensic_collection", "removable_device_control",
  "enterprise_tamper_posture", "enterprise_update_rings", "enterprise_proxy_private_ca",
  "fleet_health", "performance_budgets", "signed_release_sbom", "software_inventory",
  "provider_cve_exposure", "hunting_schema_v1", "investigation_timeline",
  "causality_graph", "safe_commands",
];
const expectedCommands = [
  "collect_snapshot", "refresh_policy", "flush_event_queue", "restart_agent",
  "run_connection_test", "terminate_process", "lock_workstation",
  "restrict_usb_storage", "restore_usb_storage", "isolate_network", "release_network",
  "terminate_process_tree", "quarantine_file", "restore_quarantined_file",
  "block_file_hash", "unblock_file_hash", "isolate_program_network",
  "release_program_network", "collect_forensic_package", "set_removable_read_only",
  "restore_removable_write_access", "disable_usb_device", "enable_usb_device",
];

const packageJson = JSON.parse(await text("package.json"));
const capabilities = await text("src/types/agent-control-plane/common.ts");
const commands = await text("src/types/agent-control-plane/commands.ts");
const schema = [
  await text("src/schemas/agent-control-plane.schema.ts"),
  await text("src/schemas/agent-command-create.schema.ts"),
].join("\n");
const telemetry = await text("src/schemas/insider-risk.schema.ts");
const telemetryContract = await text("src/types/telemetry-contract.ts");
const policy = await text("src/types/agent-control-plane/policy.ts");
const heartbeat = await text("src/services/agent-control-plane/heartbeat.service.ts");
const migration = await text("database/migrations/009_agent_091_control_plane.sql");
const model = await text("src/components/operational/endpoint-control-model.ts");
const actionRail = await text("src/components/operational/endpoint-action-rail.tsx");
const exposure = await text("src/services/agent-exposure.service.ts");
const hunting = await text("src/services/agent-hunting.service.ts");
const docker = await text("docker-compose.yml");

check("Dashboard release retains Agent 0.9.1 contract compatibility", ["0.48.0-agent-091-integration", "0.48.1-p0-runtime-gate", "0.49.0-soc-operations", "0.50.0-ga-readiness", "0.51.0-soc-ux-consolidation", "0.52.0-entity-exposure-graph", "0.55.0-enterprise-iam-platform", "0.56.0-unified-endpoint-identity-support", "0.56.1-product-closure-cleanup", "0.58.0-detection-engineering-hunt-to-rule", "0.59.0-incident-case-evidence-management", "0.60.0-endpoint-remediation-patch-management", "0.61.0-exposure-remediation", "0.62.0-open-data-fabric-integrations", "0.63.0-enterprise-security-closure", "0.63.1-enterprise-ga-hardening", "0.63.2-agent-0191-dashboard-integration", "0.63.3-r1-session-freshness", "0.63.3-r2-multitenant-auth", "0.63.3-r3-support-query-refactor", "0.63.3-r4-support-realtime", "0.63.3-r5-remote-support-state-machine", "0.63.3-r6-remote-rbac-step-up", "0.63.3-a2-agent020-compatibility", "0.63.3-r8-dashboard-architecture-cleanup", "0.63.3-r10-reproducible-builds", "0.63.3-r11-persistence-normalization", "0.63.3-r12-production-runtime-closure", "0.63.3-r13.1-shell-navigation", "0.63.3-r13.5-product-language-states"].includes(packageJson.version));
check("Legacy 0.9.1 compatibility no longer requires bundled Agent source", !(await exists("native-agent/Cargo.toml")) && !(await exists("native-agent")));
for (const capability of expectedCapabilities) check(`capability ${capability}`, capabilities.includes(`"${capability}"`));
for (const command of expectedCommands) {
  check(`command type ${command}`, commands.includes(`"${command}"`));
  check(`command schema ${command}`, schema.includes(`case "${command}"`) || [
    "collect_snapshot", "refresh_policy", "flush_event_queue", "restart_agent",
    "run_connection_test", "lock_workstation", "restrict_usb_storage",
    "restore_usb_storage", "release_network", "collect_forensic_package",
    "set_removable_read_only", "restore_removable_write_access",
  ].includes(command));
}
check("Enrollment accepts the retained capability profile plus negotiated extensions", schema.includes(".max(40)"));
check("Heartbeat accepts enterprise posture", schema.includes("agentEnterpriseHeartbeatSchema.optional()"));
check("Heartbeat never grants capabilities from version alone", heartbeat.includes("reportedCapabilities") && heartbeat.includes("existing.capabilities") && !heartbeat.includes("[...agentCapabilityIds]"));
check("Telemetry v2 remains accepted alongside 0.14.5 schema 1.1", telemetry.includes("z.enum(supportedTelemetryEventSchemaVersions)") && telemetryContract.includes('["1.0", "1.1", "2.0"]'));
check("Telemetry v2 normalized envelope is modeled", telemetry.includes("normalized:") && telemetry.includes("entityIds:") && telemetry.includes("causality:") && telemetry.includes("mitre:"));
check("Policy exposes detection rule modes", policy.includes("ruleModes: Record<string, AgentRuleMode>") && policy.includes("allowBlockMode: boolean"));
check("Policy exposes 23 response gates", expectedCommands.every((command) => {
  if (["collect_snapshot", "refresh_policy", "flush_event_queue", "restart_agent", "run_connection_test"].includes(command)) return true;
  const map = {
    terminate_process: "allowTerminateProcess", lock_workstation: "allowLockWorkstation",
    restrict_usb_storage: "allowRestrictUsbStorage", restore_usb_storage: "allowRestoreUsbStorage",
    isolate_network: "allowIsolateNetwork", release_network: "allowReleaseNetwork",
    terminate_process_tree: "allowTerminateProcessTree", quarantine_file: "allowQuarantineFile",
    restore_quarantined_file: "allowRestoreQuarantinedFile", block_file_hash: "allowBlockFileHash",
    unblock_file_hash: "allowUnblockFileHash", isolate_program_network: "allowIsolateProgramNetwork",
    release_program_network: "allowReleaseProgramNetwork", collect_forensic_package: "allowCollectForensicPackage",
    set_removable_read_only: "allowSetRemovableReadOnly", restore_removable_write_access: "allowRestoreRemovableWriteAccess",
    disable_usb_device: "allowDisableUsbDevice", enable_usb_device: "allowEnableUsbDevice",
  };
  return policy.includes(`${map[command]}: boolean`);
}));
check("Software inventory endpoint exists", await exists("src/app/api/agent/v1/software-inventory/route.ts"));
check("Exposure summary endpoint exists", await exists("src/app/api/agents/[agentId]/exposure/route.ts"));
check("Hunting schema/query endpoints exist", await exists("src/app/api/dashboard/hunting/schema/route.ts") && await exists("src/app/api/dashboard/hunting/query/route.ts"));
check("Investigation timeline/graph endpoints exist", await exists("src/app/api/dashboard/investigations/[causalityId]/timeline/route.ts") && await exists("src/app/api/dashboard/investigations/[causalityId]/graph/route.ts"));
check("Exposure never guesses CVEs without provider", exposure.includes('provider: "provider_not_configured"') && exposure.includes("findings: []"));
check("Hunting is bounded to 168h / 500 rows", hunting.includes("const RETENTION_HOURS = 168") && hunting.includes("const MAX_ROWS = 500"));
check("Endpoint Control includes Detection/Investigation/Exposure/Enterprise/Hunting", ["detection", "investigation", "exposure", "enterprise", "hunting"].every((tab) => model.includes(`"${tab}"`)));
check("Action rail retains legacy-compatible process/file/device response", ["terminate_process_tree", "quarantine_file", "block_file_hash", "isolate_program_network", "disable_usb_device"].every((command) => actionRail.includes(`"${command}"`)));
check("Migration preserves legacy Agent history/storage contract", migration.includes("create table if not exists agent_software_inventory") && migration.includes("create table if not exists agent_exposure_assessments") && !/drop\s+table/i.test(migration));
check("Docker compose preserves the existing named PostgreSQL volume", docker.includes("insideer_eye_live_data:/var/lib/postgresql/data") && docker.includes("insideer_eye_live_data:"));
check("No generic remote shell command exists", !commands.includes("remote_shell") && !commands.includes("run_shell") && !commands.includes("execute_script"));

for (const pass of passes) console.log(`PASS  ${pass}`);
if (failures.length) {
  console.error(`\nLegacy Agent 0.9.1 contract audit failed (${failures.length}):\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
console.log(`\n${passes.length}/${passes.length} legacy Agent 0.9.1 contract compatibility checks passed.`);
