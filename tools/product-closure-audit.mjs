import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const failures = [];
let passed = 0;
const read = (file) => readFile(path.join(root, file), "utf8");
const check = (label, condition, detail = "") => {
  if (condition) {
    passed += 1;
    console.log(`PASS  ${label}`);
  } else {
    failures.push(`${label}${detail ? ` — ${detail}` : ""}`);
    console.log(`FAIL  ${label}${detail ? ` — ${detail}` : ""}`);
  }
};

const pkg = JSON.parse(await read("package.json"));
const registry = await read("src/config/workspace-registry.ts");
const nav = await read("src/config/navigation.ts");
const areas = await read("src/config/product-areas.ts");
const contextNav = await read("src/components/layout/context-navigation.tsx");
const contextNavModel = await read("src/components/layout/context-navigation-model.ts");
const dataState = await read("src/components/ui/data-state.tsx");
const dataAvailability = await read("src/config/data-availability.ts");
const dataTable = await read("src/components/ui/data-table.tsx");
const overview = await read("src/app/(platform)/page.tsx");
const apps = await read("src/app/(platform)/applications/page.tsx");
const devices = await read("src/features/devices/components/device-inventory-workspace.tsx");
const detections = await read("src/features/alerts/alerts-workspace.tsx");
const detectionQueue = await read("src/features/alerts/alerts-queue-table.tsx");
const exposure = await read("src/features/soc/soc-exposure-workspace.tsx");
const hunting = await read("src/features/soc/hunt-query-studio.tsx");
const huntResults = await read("src/features/soc/hunt-result-workspace.tsx");
const support = await read("src/features/support/support-workspace.tsx");
const enterprise = await read("src/app/(platform)/enterprise-platform/page.tsx");
const incidentQueue = await read("src/features/incidents/components/incident-queue-table.tsx");
const incidentCenter = await read("src/features/incidents/components/incident-center-workspace.tsx");
const closureCss = await read("src/styles/design-system.css");
const heartbeatSchema = await read("src/schemas/agent-control-plane.schema.ts");
const heartbeatService = await read("src/services/agent-control-plane/heartbeat.service.ts");
const capabilityResolver = await read("src/lib/agents/capabilities.ts");
const actionRail = await read("src/components/operational/endpoint-action-rail.tsx");
const commandCreateService = await read("src/services/agent-control-plane/command-create.service.ts");
const apiLifecycle = await read("src/config/api-lifecycle.ts");
const aliasAgents = await read("src/app/api/agents/route.ts");
const legacyNetwork = await read("src/app/api/network/sensors/[sensorId]/actions/route.ts");

check(
  "0.56.1 closure contract is retained in current release",
  [
    "0.56.1-product-closure-cleanup",
    "0.58.0-detection-engineering-hunt-to-rule",
    "0.59.0-incident-case-evidence-management",
    "0.60.0-endpoint-remediation-patch-management",
    "0.61.0-exposure-remediation",
    "0.62.0-open-data-fabric-integrations",
    "0.63.0-enterprise-security-closure",
    "0.63.1-enterprise-ga-hardening",
    "0.63.2-agent-0191-dashboard-integration",
    "0.63.3-r1-session-freshness",
    "0.63.3-r2-multitenant-auth",
    "0.63.3-r3-support-query-refactor",
    "0.63.3-r4-support-realtime",
    "0.63.3-r5-remote-support-state-machine",
    "0.63.3-r6-remote-rbac-step-up",
    "0.63.3-r8-dashboard-architecture-cleanup",
    "0.63.3-r10-reproducible-builds",
    "0.63.3-r11-persistence-normalization",
    "0.63.3-r12-production-runtime-closure",
    "0.63.3-r13.1-shell-navigation",
    "0.63.3-r13.5-product-language-states",
  ].includes(pkg.version),
);
check(
  "one canonical workspace registry owns route identity",
  nav.includes('from "@/config/workspace-registry"') && areas.includes('from "@/config/workspace-registry"'),
);
check(
  "Command includes Analytics in canonical navigation",
  registry.includes('label: "Analytics"') && registry.includes('href: "/analytics"'),
);
check(
  "Support belongs to Operations in canonical navigation",
  registry.includes('label: "Support"') && registry.includes('areaId: "operations"'),
);
check(
  "context navigation no longer duplicates area workspaces",
  contextNav.includes("const links: ContextLink[] = entity?.links ?? []") &&
    !contextNav.includes("getAuthorizedContextLinks"),
);
check(
  "entity detail anchor navigation is retained",
  contextNav.includes("entityContext(pathname)") &&
    contextNavModel.includes('type === "incidents"') &&
    contextNavModel.includes('type === "users"') &&
    contextNavModel.includes('type === "devices"'),
);

for (const state of [
  "observed-zero",
  "no-data-window",
  "not-collected",
  "provider-unavailable",
  "permission-denied",
  "not-configured",
  "loading",
  "error",
]) {
  check(
    `data availability taxonomy includes ${state}`,
    dataAvailability.includes(`"${state}"`) || dataAvailability.includes(`${state}:`),
  );
}
check(
  "shared DataState exposes status/alert semantics",
  dataState.includes('role={urgent ? "alert" : "status"}') && dataState.includes("aria-live"),
);
check(
  "DataTable renders a truth-safe canonical semantic state for empty rows",
  dataTable.includes("emptyState?: React.ReactNode") &&
    dataTable.includes("!rows.length ?") &&
    dataTable.includes('<DataState compact state="unknown"') &&
    dataTable.includes("not receive enough source-state evidence") &&
    dataTable.includes("data-table-mobile-list"),
);
check(
  "Overview suppresses decorative globe when network evidence is absent",
  !overview.includes("<RotatingEarth") &&
    overview.includes("it was removed because it did not represent endpoint locations"),
);
check(
  "Applications distinguishes not-collected from no-data-window",
  apps.includes('state: "not-collected"') &&
    apps.includes('state: "no-data-window"') &&
    apps.includes("This is not evidence that zero applications exist"),
);
check(
  "Devices suppress measured KPIs when inventory is not collected",
  devices.includes("inventoryUnavailable") && devices.includes("sourceLabel") && devices.includes("<DataState"),
);
check(
  "Detections distinguish zero observed from filter-empty",
  detections.includes("<AlertsQueueTable") &&
    detectionQueue.includes("0 detections observed") &&
    detectionQueue.includes("none match the current queue view or search"),
);
check(
  "Exposure does not equate missing endpoint evidence with zero exposure",
  (exposure.includes("Endpoint exposure not collected") ||
    exposure.includes("No relationship evidence is available")) &&
    (exposure.includes("cannot be interpreted as zero exposure") || exposure.includes("not proof of zero exposure")),
);
check(
  "Hunting empty states retain explicit query truth",
  hunting.includes("<HuntResultWorkspace") &&
    huntResults.includes('state="not-collected"') &&
    huntResults.includes("Query evidence not collected") &&
    huntResults.includes('state={result.coverage.completeness === "complete" ? "observed-zero" : "unknown"}') &&
    huntResults.includes("completed its declared source/window coverage") &&
    huntResults.includes("zero returned rows are not proof of zero evidence"),
);
check(
  "Support empty state does not imply remote access",
  support.includes("No remote access is implied by this empty state"),
);
check(
  "Incident empty state is provider-truth aware",
  incidentCenter.includes('truthState === "not-configured"') &&
    incidentCenter.includes('state: "provider-unavailable"') &&
    incidentQueue.includes("<DataState"),
);
check(
  "Enterprise Platform distinguishes configuration from evidence",
  enterprise.includes("Configuration, observation and proven availability remain separate states") &&
    enterprise.includes("No streaming replica evidence"),
);

check(
  "mid-width workspace heroes collapse before clipping",
  /@media\s*\(max-width:\s*1280px\)/.test(closureCss) &&
    /grid-template-columns\s*:\s*minmax\(0,\s*1fr\)/.test(closureCss),
);
check(
  "focus indicator has a two-pixel perimeter-equivalent",
  /outline\s*:\s*2px\s+solid\s+var\(--ring\)/.test(closureCss) && /outline-offset\s*:\s*2px/.test(closureCss),
);
check(
  "touch-target utility provides 44 CSS px target",
  /min-width\s*:\s*2\.75rem/.test(closureCss) && /min-height\s*:\s*2\.75rem/.test(closureCss),
);

check(
  "heartbeat schema supports explicit capability refresh",
  heartbeatSchema.includes("capabilities: z.array(agentCapabilityIdSchema).max(64).optional()"),
);
check(
  "heartbeat service never grants capabilities from version",
  heartbeatService.includes("reportedCapabilities") &&
    heartbeatService.includes("existing.capabilities") &&
    !heartbeatService.includes("[...agentCapabilityIds]"),
);
check(
  "explicit empty capability advertisement revokes the prior set",
  heartbeatService.includes("input.agent.capabilities !== undefined") &&
    heartbeatService.includes("reportedCapabilities ?? []"),
);
for (const capability of ["remote.view", "remote.control", "jit.elevation", "process.kill", "network.isolate"]) {
  check(`operational capability resolver exposes ${capability}`, capabilityResolver.includes(`"${capability}"`));
}
check(
  "endpoint actions are capability-led rather than version-led",
  actionRail.includes("Capabilities ready") && actionRail.includes("Version alone never enables"),
);
check(
  "command service enforces per-command negotiated capabilities",
  commandCreateService.includes("missingCapabilitiesForAgentCommand") &&
    commandCreateService.includes("missingCapabilities.length"),
);
check(
  "capability resolver maps high-impact command families",
  capabilityResolver.includes("terminate_process:") &&
    capabilityResolver.includes("isolate_network:") &&
    capabilityResolver.includes("file_quarantine") &&
    capabilityResolver.includes("removable_device_control"),
);

check(
  "API lifecycle registry owns deprecation metadata",
  apiLifecycle.includes("API_DEPRECATION_SUNSET") &&
    apiLifecycle.includes("agentEnrollmentAlias") &&
    apiLifecycle.includes("networkSensorAction"),
);
check(
  "POST /api/agents compatibility alias uses lifecycle registry",
  aliasAgents.includes("apiDeprecationHeaders(apiLifecycle.agentEnrollmentAlias)"),
);
check(
  "legacy network sensor control uses lifecycle registry",
  legacyNetwork.includes("apiDeprecationHeaders(apiLifecycle.networkSensorAction)"),
);

const activeOldAgentRefs = [];
async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const output = [];
  for (const entry of entries) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) output.push(...(await walk(full)));
    else output.push(full);
  }
  return output;
}
for (const file of await walk(path.join(root, "src"))) {
  if (!/\.(ts|tsx)$/.test(file)) continue;
  const source = await readFile(file, "utf8");
  if (!source.includes("0.9.1")) continue;
  const relative = path.relative(root, file).replaceAll("\\", "/");
  activeOldAgentRefs.push(relative);
}
check(
  "active source has no Agent 0.9.1 release references",
  activeOldAgentRefs.length === 0,
  activeOldAgentRefs.join(", "),
);

console.log(`\n${passed}/${passed + failures.length} Product Closure 0.56.1 checks passed.`);
if (failures.length) {
  console.error("\nProduct Closure audit failed:\n- " + failures.join("\n- "));
  process.exit(1);
}
