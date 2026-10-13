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

const packageJson = JSON.parse(await text("package.json"));
const dockerfile = await text("Dockerfile");
const service = await text("src/services/agent-p0-readiness.service.ts");
const route = await text("src/app/api/agents/[agentId]/p0-readiness/route.ts");
const panel = await text("src/components/operational/endpoint-control-security-panels.tsx");
const details = await text("src/components/operational/endpoint-control-details.tsx");
const runtimeGate = await text("scripts/p0-runtime-gate.mjs");
const powershell = await text("VERIFY-INSIDEER-EYE.ps1");
const liveSetup = await text("SETUP-LIVE.ps1");
const commands = await text("src/types/agent-control-plane/commands.ts");

check("P0 runtime gate is retained in current release", ["0.48.1-p0-runtime-gate", "0.49.0-soc-operations", "0.50.0-ga-readiness", "0.51.0-soc-ux-consolidation", "0.52.0-entity-exposure-graph", "0.55.0-enterprise-iam-platform", "0.56.0-unified-endpoint-identity-support", "0.56.1-product-closure-cleanup", "0.58.0-detection-engineering-hunt-to-rule", "0.59.0-incident-case-evidence-management", "0.60.0-endpoint-remediation-patch-management", "0.61.0-exposure-remediation", "0.62.0-open-data-fabric-integrations", "0.63.0-enterprise-security-closure", "0.63.1-enterprise-ga-hardening", "0.63.2-agent-0191-dashboard-integration", "0.63.3-r1-session-freshness", "0.63.3-r2-multitenant-auth", "0.63.3-r3-support-query-refactor", "0.63.3-r4-support-realtime", "0.63.3-r5-remote-support-state-machine", "0.63.3-r6-remote-rbac-step-up", "0.63.3-a2-agent020-compatibility", "0.63.3-r8-dashboard-architecture-cleanup", "0.63.3-r10-reproducible-builds", "0.63.3-r11-persistence-normalization", "0.63.3-r12-production-runtime-closure", "0.63.3-r13.1-shell-navigation", "0.63.3-r13.5-product-language-states"].includes(packageJson.version));
check("P0 source audit script is wired", packageJson.scripts?.["p0:source"] === "node scripts/p0-source-audit.mjs");
check("P0 runtime gate script is wired", packageJson.scripts?.["p0:runtime"] === "node scripts/p0-runtime-gate.mjs");
check("Docker runtime contains P0 gate", dockerfile.includes("/app/scripts/p0-runtime-gate.mjs"));
check("P0 readiness API exists", await exists("src/app/api/agents/[agentId]/p0-readiness/route.ts"));
check("P0 readiness route is session/RBAC protected", route.includes('authorizeApi("agents.view"'));
check("P0 readiness is capability-negotiated instead of version-gated", service.includes('agent.capabilities.includes("health")') && service.includes('agent.capabilities.includes("safe_commands")'));
check("P0 readiness service checks telemetry v2", service.includes('event.schemaVersion === "2.0"'));
check("P0 readiness service checks policy acknowledgement", service.includes('latestHeartbeat.policy.state === "acknowledged"'));
check("P0 readiness service checks software inventory", service.includes('"software-inventory"'));
check("P0 readiness service checks enterprise posture", service.includes('"enterprise-posture"'));
check("P0 readiness service checks backlog drain", service.includes("backlogDrainObserved"));
check("P0 readiness service checks reconnect gaps", service.includes("reconnectGapObserved"));
check("Runtime readiness UI tab is exposed without internal P0 jargon", details.includes('{ id: "runtime-readiness", label: "Runtime readiness" }'));
check("Runtime readiness UI renders live evidence from the retained API", panel.includes("Runtime readiness") && panel.includes("/p0-readiness"));
check("Runtime gate verifies migration 009", runtimeGate.includes("009_agent_091_control_plane.sql"));
check("Runtime gate verifies telemetry v2", runtimeGate.includes('schemaVersion === "2.0"'));
check("Runtime gate verifies enterprise posture", runtimeGate.includes("enterprisePosture"));
check("Runtime gate verifies inventory", runtimeGate.includes("softwareInventory"));
check("Runtime gate does not write command rows", !/insert\s+into\s+agent_commands/i.test(runtimeGate));
check("Runtime gate does not auto-run high-impact commands", !runtimeGate.includes("terminate_process") && !runtimeGate.includes("quarantine_file"));
check("PowerShell P0 gate never deletes Docker volumes", !/docker compose down[^\r\n]*(?:-v|--volumes)/i.test(powershell));
check("Maintained PowerShell verifier performs Docker production build", powershell.includes("docker compose") && powershell.includes("build") && powershell.includes("console"));
check("Maintained live setup applies the additive migration chain through the one-shot migrator", liveSetup.includes("docker compose run --rm migrate") && !liveSetup.includes("npm run db:migrate"));
check("Generic verifier remains release-scoped instead of embedding legacy Agent startup", powershell.includes("$ExpectedVersion") && !powershell.includes("insideer-eye-agent.exe"));

const commandCount = [...commands.matchAll(/^\s*"([a-z_]+)",?$/gm)]
  .map((match) => match[1])
  .filter((value) => [
    "collect_snapshot", "refresh_policy", "flush_event_queue", "restart_agent",
    "run_connection_test", "terminate_process", "lock_workstation",
    "restrict_usb_storage", "restore_usb_storage", "isolate_network", "release_network",
    "terminate_process_tree", "quarantine_file", "restore_quarantined_file",
    "block_file_hash", "unblock_file_hash", "isolate_program_network",
    "release_program_network", "collect_forensic_package", "set_removable_read_only",
    "restore_removable_write_access", "disable_usb_device", "enable_usb_device",
  ].includes(value)).length;
check("Command contract remains 23 governed types", commandCount === 23, `found ${commandCount}`);

for (const pass of passes) console.log(`PASS  ${pass}`);
if (failures.length) {
  console.error(`\nP0 source audit failed (${failures.length}):\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
console.log(`\n${passes.length}/${passes.length} P0 source checks passed.`);
