import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const failures = [];
const checks = [];

function record(ok, label, detail = "") {
  checks.push({ ok, label, detail });
  if (!ok) failures.push(detail ? label + ": " + detail : label);
}

function read(relativePath, base = root) {
  return readFileSync(path.join(base, relativePath), "utf8").replace(/\r\n/g, "\n");
}

function json(relativePath, base = root) {
  return JSON.parse(read(relativePath, base));
}

function sameValues(actual, expected) {
  return actual.length === expected.length && actual.every((value, index) => value === expected[index]);
}

function extractTsArray(source, name) {
  const block = source.match(new RegExp("(?:export\\s+)?const\\s+" + name + "\\s*=\\s*\\[([\\s\\S]*?)\\]\\s*as const"));
  if (!block) throw new Error("Unable to find TypeScript array " + name);
  return [...block[1].matchAll(/"([^"]+)"/g)].map((match) => match[1]);
}

function pascalToSnake(value) {
  return value.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();
}

function extractRustEnum(source, name) {
  const block = source.match(new RegExp("enum\\s+" + name + "\\s*\\{([\\s\\S]*?)\\n\\}"));
  if (!block) throw new Error("Unable to find Rust enum " + name);
  return block[1]
    .split("\n")
    .map((line) => line.trim().replace(/,.*/, ""))
    .filter((line) => /^[A-Z][A-Za-z0-9]+$/.test(line))
    .map(pascalToSnake);
}

function extractRustSensors(source) {
  const constants = Object.fromEntries(
    [...source.matchAll(/const\s+([A-Z0-9_]+):\s*&str\s*=\s*"([^"]+)"/g)].map((match) => [match[1], match[2]]),
  );
  const block = source.match(/CANONICAL_SENSOR_IDS:\s*\[&str;\s*\d+\]\s*=\s*\[([\s\S]*?)\];/);
  if (!block) throw new Error("Unable to find Rust canonical sensor catalog");
  return block[1]
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean)
    .map((name) => constants[name]);
}

function extractEnrollmentCapabilities(source, sensors) {
  const block = source.match(/\.chain\(\[([\s\S]*?)\]\)\s*\.collect\(\)/);
  if (!block) throw new Error("Unable to find enrollment capability chain");
  return [...sensors, ...[...block[1].matchAll(/"([^"]+)"\.to_string\(\)/g)].map((match) => match[1])];
}

const manifest = json("contracts/agent/a2d1-capability-manifest.json");
const traceability = json("contracts/agent/a2d1-capability-traceability-v1.json");
const authority = json("contracts/agent/authority/manifest.json");
const compatibility = json("contracts/agent/compatibility.json");
const dashboardContract = json("contracts/agent/dashboard-agent-contract.json");
const currentAgentVersion = dashboardContract.currentExternalAgentBaseline;
const currentSensors = [...manifest.canonicalSensors, "session_presence"];
const currentAdvertisedCapabilities = [
  ...currentSensors,
  ...manifest.advertisedCapabilities.filter((capability) => !manifest.canonicalSensors.includes(capability)),
];

const dashboardCapabilities = extractTsArray(read("src/types/agent-control-plane/common.ts"), "agentCapabilityIds");
const dashboardCommands = extractTsArray(read("src/types/agent-control-plane/commands.ts"), "agentCommandTypes");
const dashboardSensors = extractTsArray(
  read("src/features/agents/components/agent-sensor-visualization.tsx"),
  "canonicalAgentSensorIds",
);
const expectedDashboardOnly = [
  "secure_support_channel",
  "attended_remote_view",
  "attended_remote_control",
  "jit_elevation",
];

record(
  sameValues(dashboardSensors, currentSensors),
  "Dashboard matches the current eleven-sensor Agent registry",
);
record(sameValues(dashboardCommands, manifest.safeCommands), "Dashboard 23-command catalog matches Agent manifest");
record(
  currentAdvertisedCapabilities.every((capability) => dashboardCapabilities.includes(capability)),
  "Dashboard accepts every Agent-advertised capability",
);
record(
  sameValues(
    dashboardCapabilities.filter((capability) => !currentAdvertisedCapabilities.includes(capability)),
    expectedDashboardOnly,
  ),
  "Dashboard-only capability IDs are the reviewed support authority set",
);
record(authority.authorityVersion === manifest.authority.version, "Authority version matches capability manifest");
record(authority.bundleSha256 === manifest.authority.bundleSha256, "Authority bundle hash matches capability manifest");

const currentCompatibility = compatibility.agents.find(
  (agent) => agent.version === currentAgentVersion,
);
record(currentAgentVersion === "0.20.0-beta.5", "Current external Agent baseline is beta.5");
record(
  currentCompatibility?.connectedExperience?.heartbeatReceipt === "authority-bound-v2",
  "Compatibility prefers heartbeat receipt v2",
);
record(
  sameValues(currentCompatibility?.connectedExperience?.heartbeatCompatibility ?? [], ["1.0", "1.1"]),
  "Compatibility declares heartbeat 1.0 and 1.1 intentionally",
);
record(
  currentCompatibility?.connectedExperience?.policyAuthorityReceipt === "policy-authority-bound-v1",
  "Compatibility requires policy authority receipt v1",
);

const heartbeatSchema = read("src/schemas/agent-control-plane.schema.ts");
for (const marker of [
  '"1.0"',
  '"1.1"',
  '"1.2"',
  "coverageScopeId",
  "lastProviderAt",
  "lastEventAt",
  "lastStateTransitionAt",
  "providerGeneration",
  "edgeChannelDropped",
  "nativeEventsLost",
  "nativeRealtimeBuffersLost",
  "nativeLogBuffersLost",
  "nativeLossTelemetry",
  "restartCount",
]) {
  record(heartbeatSchema.includes(marker), "Heartbeat schema preserves " + marker);
}

const policyAuthority = read("src/lib/agents/policy-authority.ts") + read("src/config/connected-experience.ts");
for (const marker of [
  "policy-authority-bound-v1",
  "policySha256",
  "audienceDeviceId",
  "tenantId",
  "organizationId",
  "environmentId",
  "expiresAt",
]) {
  record(policyAuthority.includes(marker), "Policy authority binds " + marker);
}

const sensorUi = read("src/features/agents/components/agent-detail-overview-sensors.tsx");
record(sensorUi.includes("Eleven canonical endpoint capabilities"), "Sensor UI declares eleven canonical capabilities");
record(sensorUi.includes("Provider composition"), "Sensor UI exposes composite providers");
record(
  sensorUi.includes("Native event loss") && sensorUi.includes("Native buffer loss"),
  "Sensor UI exposes separate loss domains",
);

const policyUi = read("src/features/agents/components/agent-detail-activity-policy.tsx");
for (const field of [
  "health",
  "processActivity",
  "registryActivity",
  "dataMovement",
  "networkAttribution",
  "usbPortMonitoring",
  "foregroundActivity",
  "clipboardActivity",
  "removableTransferCorrelation",
  "sessionPresence",
  "safeCommands",
]) {
  record(policyUi.includes("policy.capabilities." + field), "Policy UI exposes " + field);
}

const allowedStatuses = new Set(traceability.statusVocabulary);
const matrixIds = traceability.capabilities.map((entry) => entry.featureId);
record(
  sameValues(matrixIds, manifest.advertisedCapabilities),
  "Traceability matrix covers Agent capabilities in source order",
);
record(sameValues(traceability.safeCommands, manifest.safeCommands), "Traceability matrix covers all safe commands");
record(
  traceability.remoteSupportProviderCapabilities.length === 5,
  "Traceability matrix separates five provider capabilities",
);
record(traceability.eventFamilies.length >= 9, "Traceability matrix covers telemetry event families");

for (const entry of traceability.capabilities) {
  const merged = { ...traceability.defaults[entry.class], ...entry };
  for (const field of traceability.requiredFields) {
    record(merged[field] !== undefined && merged[field] !== "", "Traceability " + entry.featureId + " has " + field);
  }
  record(allowedStatuses.has(merged.finalStatus), "Traceability " + entry.featureId + " has allowed status");
  record(
    ["VISIBLE_UI", "CONTROLLED_UI", "LOCAL_ONLY", "SERVER_ONLY", "INTENTIONALLY_UNSURFACED"].includes(
      merged.surfacingDecision,
    ),
    "Traceability " + entry.featureId + " has reviewed surfacing decision",
  );
}

const defaultAgentRoot = path.resolve(
  root,
  "..",
  "..",
  "insideer-eye-agent-rc19-7r8-windows-native-qualification-candidate-h13-dev",
  "IE-7R8-H13",
);
const agentRoot = process.env.A2D1_AGENT_ROOT || defaultAgentRoot;
const requireAgentSource = process.env.A2D1_REQUIRE_AGENT_SOURCE === "1";

if (existsSync(path.join(agentRoot, "src/sensors/catalog.rs"))) {
  const agentSensorsSource = read("src/sensors/catalog.rs", agentRoot);
  const agentCommandsSource = read("src/models/commands_alerts.rs", agentRoot);
  const agentEnrollmentSource = read("src/runtime/enrollment.rs", agentRoot);
  const agentRemoteSource = read("src/models/employee_support.rs", agentRoot);
  const agentSensors = extractRustSensors(agentSensorsSource);
  const agentCommands = extractRustEnum(agentCommandsSource, "SafeCommandType");
  const agentCapabilities = extractEnrollmentCapabilities(agentEnrollmentSource, agentSensors);
  const agentRemoteCapabilities = extractRustEnum(agentRemoteSource, "RemoteSupportProviderCapability");

  const currentManifest = json("contracts/a2d3-endpoint-operations-manifest.json", agentRoot);
  record(sameValues(agentSensors, currentSensors), "Exact Agent sensor source matches the current eleven-sensor contract");
  record(sameValues(agentCommands, manifest.safeCommands), "Exact Agent command source matches the shared manifest");
  record(
    sameValues(agentCapabilities, currentAdvertisedCapabilities),
    "Exact Agent enrollment source matches the current capability contract",
  );
  record(
    sameValues(agentRemoteCapabilities, manifest.remoteSupportProviderCapabilities),
    "Live H13 remote provider source matches shared manifest",
  );
  record(currentManifest.candidate.version === currentAgentVersion, "Exact Agent manifest matches the current baseline");
  record(sameValues(currentManifest.canonicalSensors, currentSensors), "Exact Agent manifest carries all eleven sensors");
  record(sameValues(currentManifest.safeCommands, manifest.safeCommands), "Exact Agent manifest carries all safe commands");
  record(
    read("contracts/authority/manifest.json", agentRoot) === read("contracts/agent/authority/manifest.json"),
    "Agent and Dashboard authority manifests are byte-identical",
  );
} else {
  record(!requireAgentSource, "Live H13 source available for convergence audit", "missing " + agentRoot);
}

console.log(
  JSON.stringify(
    {
      audit: "A2D1 Agent-Dashboard capability convergence",
      agentSourceMode: existsSync(path.join(agentRoot, "src/sensors/catalog.rs"))
        ? "exact-agent-source"
        : "checked-in-current-contract",
      checks: checks.length,
      passed: checks.filter((check) => check.ok).length,
      failed: failures.length,
      failures,
    },
    null,
    2,
  ),
);

if (failures.length) process.exit(1);
