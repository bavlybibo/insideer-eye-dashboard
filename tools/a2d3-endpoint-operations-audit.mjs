import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const checks = [];
const failures = [];

function read(relativePath, base = root) {
  return readFileSync(path.join(base, relativePath), "utf8").replace(/\r\n/g, "\n");
}

function check(condition, label) {
  checks.push({ label, ok: Boolean(condition) });
  if (!condition) failures.push(label);
}

const common = read("src/types/agent-control-plane/common.ts");
const heartbeat = read("src/schemas/agent-control-plane.schema.ts");
const sessionPresenceSchema = read("src/schemas/agent-session-presence.schema.ts");
const telemetry = read("src/types/session-presence-events.ts");
const observations = read("src/app/api/agents/[agentId]/observations/route.ts");
const endpointSession = read("src/components/operational/endpoint-control-user-context-panel.tsx");
const agentSession = read("src/features/agents/components/agent-detail-overview-sensors.tsx");
const userSession = read("src/features/users/components/user-endpoint-activity.tsx");
const metadataMigration = read("database/migrations/045_a2d3_endpoint_operations.sql");
const metadataService = read("src/services/agent-management-metadata.service.ts");
const metadataRepository = read("src/repositories/agent-management-metadata.repository.ts");
const metadataRoute = read("src/app/api/agents/[agentId]/metadata/route.ts");
const actionRail = read("src/components/operational/endpoint-action-rail.tsx");
const support = read("src/features/support/support-workspace-overview.tsx");
const commandTypes = read("src/types/agent-control-plane/commands.ts");

check(common.includes('"session_presence"'), "Dashboard capability vocabulary includes session_presence");
check(heartbeat.includes('z.enum(["1.0", "1.1", "1.2"])'), "Heartbeat 1.2 is accepted");
for (const field of ["sessionId", "userSidHash", "sessionType", "connectionState", "lockState", "lastTransitionAt", "providerState"]) {
  check(sessionPresenceSchema.includes(field), `Session presence schema includes ${field}`);
}
for (const eventType of ["session_logon", "session_logoff", "session_lock", "session_unlock", "session_remote_disconnect"]) {
  check(telemetry.includes(`"${eventType}"`), `Telemetry vocabulary accepts ${eventType}`);
}
check(observations.includes('"session"') && observations.includes("currentSessions"), "Session observations expose heartbeat state and transitions");
check(endpointSession.includes("Interactive session presence"), "Endpoint Control surfaces session presence");
check(agentSession.includes("Console and RDP truth"), "Agent Detail surfaces session presence");
check(userSession.includes("Windows session presence") && userSession.includes("Operational timeline"), "User 360 surfaces presence and bounded timeline");
check(metadataMigration.includes("force row level security"), "Agent metadata is protected by forced RLS");
check(metadataMigration.includes("foreign key (tenant_id,agent_id) references managed_agents"), "Agent metadata is bound to canonical Agent identity");
check(metadataRepository.includes("version=version+1") && metadataService.includes("AGENT_METADATA_VERSION_CONFLICT"), "Agent metadata uses optimistic concurrency");
check(metadataService.includes("oldValue") && metadataService.includes("newValue") && metadataService.includes("reason"), "Agent metadata audit retains old/new values and reason");
check(metadataRoute.includes('authorizeApi("agents.manage"'), "Agent metadata mutation enforces agents.manage");
check(actionRail.includes("ResponseReadiness") && actionRail.includes("verificationSummary") && actionRail.includes("restartProof"), "Response Center exposes readiness, terminal verification and restart proof");
check(support.includes("Needs IT") && support.includes("SLA attention") && support.includes("Attended sessions"), "Support operations exposes canonical queue pressure");

const commandMatch = commandTypes.match(/export const agentCommandTypes = \[([\s\S]*?)\] as const/);
const commands = commandMatch ? [...commandMatch[1].matchAll(/"([^"]+)"/g)].map((match) => match[1]) : [];
check(commands.length === 23, "Exactly 23 fixed typed Agent commands remain exposed");
check(!commands.some((command) => /shell|powershell|execute|arbitrary/.test(command)), "No arbitrary shell command exists");

const defaultAgentRoot = "C:/Users/PC/Downloads/insideer-eye-agent-a2d3-endpoint-operations-dev/IE-A2D3-DEV";
const agentRoot = process.env.A2D3_AGENT_ROOT || defaultAgentRoot;
check(existsSync(path.join(agentRoot, "contracts/a2d3-endpoint-operations-manifest.json")), "A2D3 Agent development manifest is available");
if (existsSync(path.join(agentRoot, "contracts/a2d3-endpoint-operations-manifest.json"))) {
  const manifest = JSON.parse(read("contracts/a2d3-endpoint-operations-manifest.json", agentRoot));
  check(manifest.candidate.version === "0.20.0-beta.4", "A2D3 Agent uses the next development version");
  check(manifest.candidate.h13Mutable === false, "A2D3 manifest declares H13 immutable");
  check(manifest.canonicalSensors.length === 11 && manifest.canonicalSensors.includes("session_presence"), "A2D3 Agent declares eleven canonical sensors");
  check(manifest.safeCommands.length === 23 && manifest.arbitraryShell === false, "A2D3 Agent preserves the fixed command model");
  check(manifest.fileTransferTruth.unsupported.includes("universal source-file to destination-file copy causality"), "File-copy causality remains explicitly unsupported");
}

console.log(JSON.stringify({ audit: "A2D3 endpoint operations", checks, failures, result: failures.length ? "FAIL" : "PASS" }, null, 2));
if (failures.length) process.exit(1);
