import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

const root = process.cwd();
const failures = [];
const checks = [];
const read = (file) => readFile(path.join(root, file), "utf8");
const check = (label, condition) => (condition ? checks.push(label) : failures.push(label));

const pkg = JSON.parse(await read("package.json"));
const migration = await read("database/migrations/010_soc_operations.sql");
const nav = await read("src/config/navigation.ts");
const workspaceRegistry = await read("src/config/workspace-registry.ts");
const rbac = await read("src/config/rbac.ts");
const response = await read("src/services/soc/response.service.ts");
const policy = await read("src/services/soc/policy.service.ts");
const policyRepository = await read("src/repositories/soc/policy.repository.ts");
const provider = await read("src/services/soc/exposure-provider.service.ts");
const hunting = await read("src/services/agent-hunting.service.ts");
const audit = await read("src/services/soc/audit.service.ts");
const fleet = await read("src/services/soc/fleet.service.ts");
const incident = await read("src/services/soc/incident.service.ts");
const workspace = await read("src/features/soc/soc-operations-workspace.tsx");
const responseUi = await read("src/features/soc/soc-response-launcher.tsx");
const env = await read(".env.example");

check(
  "P1 SOC foundation is retained",
  [
    "0.49.0-soc-operations",
    "0.50.0-ga-readiness",
    "0.51.0-soc-ux-consolidation",
    "0.52.0-entity-exposure-graph",
    "0.55.0-enterprise-iam-platform",
    "0.56.0-unified-endpoint-identity-support",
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
    "0.63.3-a2-agent020-compatibility",
    "0.63.3-r8-dashboard-architecture-cleanup",
    "0.63.3-r10-reproducible-builds",
    "0.63.3-r11-persistence-normalization",
    "0.63.3-r12-production-runtime-closure",
    "0.63.3-r13.1-shell-navigation",
    "0.63.3-r13.5-product-language-states",
  ].includes(pkg.version),
);
check(
  "SOC navigation retains the operations foundation",
  ['href: "/incidents"', 'href: "/soc/hunting"', 'href: "/soc/exposure"'].every((value) =>
    workspaceRegistry.includes(value),
  ),
);
check(
  "SOC permissions are role-bound",
  ["soc.view", "soc.response.manage", "hunting.view", "hunting.manage", "exposure.sync", "policies.rollout"].every(
    (value) => rbac.includes(`"${value}"`),
  ),
);
check(
  "Migration 010 creates fleet response campaigns",
  migration.includes("create table if not exists soc_response_campaigns"),
);
check(
  "Migration 010 creates policy versions and rollout targets",
  migration.includes("agent_policy_versions") && migration.includes("agent_policy_rollout_targets"),
);
check(
  "Migration 010 creates durable saved hunts and run history",
  migration.includes("hunting_saved_queries") && migration.includes("hunting_query_runs"),
);
check(
  "Migration 010 creates fleet hunting indexes",
  migration.includes("telemetry_events_device_time_idx") &&
    migration.includes("telemetry_events_causality_time_idx") &&
    migration.includes("telemetry_events_record_gin_idx"),
);
check(
  "Fleet inventory is PostgreSQL-backed",
  fleet.includes("from managed_agents a") &&
    fleet.includes("agent_heartbeats") &&
    fleet.includes("agent_exposure_assessments"),
);
check(
  "Incident workspace resolves investigation timeline and graph",
  incident.includes("getInvestigationTimeline") && incident.includes("getInvestigationGraph"),
);
check(
  "Fleet response reuses governed per-Agent command service",
  response.includes("createAgentCommand") && response.includes("MAX_TARGETS = 50"),
);
check("Fleet response UI defaults to dry-run", responseUi.includes("dryRun") && responseUi.includes("useState(true)"));
check(
  "Policy history records broad rollout truthfully",
  policy.includes('return "broad"') && policyRepository.includes("agent_policy_rollout_targets"),
);
check(
  "Exposure provider is opt-in",
  provider.includes("EXPOSURE_PROVIDER_MODE") && env.includes("EXPOSURE_PROVIDER_MODE=disabled"),
);
check(
  "Exposure provider uses explicit CPE and NVD vulnerable filter",
  provider.includes("cpe:2.3:") &&
    provider.includes("resolveExplicitCpe") &&
    provider.includes("cpeName") &&
    provider.includes("isVulnerable"),
);
check(
  "Exposure provider does not use fuzzy product-name CVE lookup",
  !provider.includes("keywordSearch") && !provider.includes("keywordExactMatch"),
);
check(
  "Exposure provider uses the governed provider egress boundary",
  provider.includes("providerRequest") && !provider.includes("await fetch("),
);
check(
  "CISA KEV evidence is used for prioritization",
  provider.includes("knownRansomwareCampaignUse") &&
    (provider.includes("CISA KEV / known exploitation") ||
      provider.includes("Confirmed exploitation evidence (CISA KEV/NVD)")),
);
check(
  "Hunting remains bounded and persists run history",
  hunting.includes("MAX_ROWS = 500") && hunting.includes("hunting_query_runs"),
);
check(
  "Saved hunts are tenant-scoped and visibility-scoped",
  hunting.includes("hunting_saved_queries") && hunting.includes("visibility='team' or owner_id"),
);
check(
  "Audit Center uses persistent security audit records",
  audit.includes("security_audit_events") && audit.includes("event_type"),
);
check(
  "SOC workspace composes fleet, queue, response and governance",
  ["SocFleetPanel", "SocQueuePanel", "SocResponseLauncher", "SocGovernancePanel"].every((value) =>
    workspace.includes(value),
  ),
);

const routeFiles = [];
async function walk(dir) {
  for (const entry of await readdir(path.join(root, dir), { withFileTypes: true })) {
    const next = path.join(dir, entry.name);
    if (entry.isDirectory()) await walk(next);
    else if (entry.name === "route.ts") routeFiles.push(next.replaceAll("\\", "/"));
  }
}
await walk("src/app/api/soc");
check(
  "SOC APIs cover overview/fleet/detections/incidents/response/policies/exposure/hunts/audit",
  routeFiles.length >= 10,
);

const p2Mode = process.argv.includes("--p2");
if (p2Mode) {
  const migration011 = await read("database/migrations/011_ga_readiness.sql");
  const realtime = await read("src/app/api/soc/stream/route.ts");
  const schedules = await read("src/services/soc/scheduled-hunt.service.ts");
  const exports = await read("src/services/soc/export.service.ts");
  const rings = await read("src/services/soc/update-ring.service.ts");
  const slo = await read("src/services/soc/slo.service.ts");
  const ga = await read("src/services/soc/platform-health.service.ts");
  const gaWorkspace = await read("src/features/soc/platform-health-workspace.tsx");
  const appShell = await read("src/components/layout/app-shell.tsx");
  const tokens = await read("src/styles/design-system.css");
  const motion = await read("src/styles/design-system.css");
  const packageJson = JSON.parse(await read("package.json"));
  const dockerCompose = await read("docker-compose.yml");
  const schedulerRunner = await read("runtime/scheduled-hunt-runner.mjs");
  const p2Verifier = await read("SETUP-LIVE.ps1");
  const scaleHarness = await read("RUN-P2-SCALE-SOAK.ps1");
  const recoveryHarness = await read("RUN-P2-RECOVERY-DRILLS.ps1");
  const uxHardening = await read("src/styles/design-system.css");

  check(
    "P2 release lineage is retained",
    [
      "0.50.0-ga-readiness",
      "0.51.0-soc-ux-consolidation",
      "0.52.0-entity-exposure-graph",
      "0.55.0-enterprise-iam-platform",
      "0.56.0-unified-endpoint-identity-support",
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
      "0.63.3-a2-agent020-compatibility",
      "0.63.3-r8-dashboard-architecture-cleanup",
      "0.63.3-r10-reproducible-builds",
      "0.63.3-r11-persistence-normalization",
      "0.63.3-r12-production-runtime-closure",
      "0.63.3-r13.1-shell-navigation",
      "0.63.3-r13.5-product-language-states",
    ].includes(packageJson.version),
  );
  check(
    "Migration 011 persists scheduled hunts",
    migration011.includes("hunting_schedules") && migration011.includes("hunting_schedule_runs"),
  );
  check("Migration 011 persists governed export receipts", migration011.includes("soc_export_receipts"));
  check("Migration 011 persists desired update rings", migration011.includes("agent_update_ring_assignments"));
  check(
    "Migration 011 persists GA scale and drill evidence",
    migration011.includes("ga_scale_runs") && migration011.includes("ga_drill_runs"),
  );
  check(
    "Realtime SOC uses authenticated SSE",
    realtime.includes("text/event-stream") && realtime.includes('authorizeApi("soc.view"'),
  );
  check("Realtime stream is change-driven", realtime.includes("cursorChanged") && realtime.includes("soc-update"));
  check(
    "Scheduled hunts require bounded cadence",
    schedules.includes("cadence_minutes") && schedules.includes("10080"),
  );
  check(
    "Scheduled hunt runner requires a secret",
    schedules.includes("authenticatePlatformScheduler") && schedulerRunner.includes("PLATFORM_SCHEDULER_TOKEN"),
  );
  check(
    "Exports are bounded and SHA-256 receipted",
    exports.includes("slice(0, 5000)") &&
      exports.includes('createHash("sha256")') &&
      exports.includes("soc_export_receipts"),
  );
  check(
    "Update-ring UI is desired-state truthful",
    rings.includes("desiredRing") && rings.includes("deployment-config owned"),
  );
  check(
    "SLO dashboard calculates percentile latency",
    slo.includes("percentile_cont(0.95)") && slo.includes("commandP95Ms") && slo.includes("huntP95Ms"),
  );
  check(
    "Platform Health composes runtime evidence",
    ga.includes("scaleRuns") && ga.includes("readinessChecks") && ga.includes("updateRings"),
  );
  check(
    "Platform Health UI exposes SLO, schedules, update rings and recovery evidence",
    ["24-hour service objectives", "Scheduled hunts", "Update ring alignment", "Reliability validation"].every(
      (value) => gaWorkspace.includes(value),
    ),
  );
  check(
    "Accessibility skip link remains present",
    appShell.includes('href="#main-content"') && appShell.includes('id="main-content"'),
  );
  check("Accessibility focus-visible baseline remains present", tokens.includes(":focus-visible"));
  check("Reduced-motion baseline remains present", motion.includes("prefers-reduced-motion"));
  check("Forced-colors accessibility baseline is present", uxHardening.includes("forced-colors: active"));
  check(
    "Scheduled hunts have a Docker runner",
    dockerCompose.includes("scheduler:") && schedulerRunner.includes("/api/internal/hunts/scheduled/run"),
  );
  check(
    "Scheduled-hunt runner stays idle when token is absent",
    schedulerRunner.includes("PLATFORM_SCHEDULER_TOKEN") && schedulerRunner.includes("scheduler.disabled"),
  );
  check(
    "Maintained deployment preserves the PostgreSQL volume while applying the migration chain through the one-shot migrator",
    p2Verifier.includes("docker compose run --rm migrate") &&
      !p2Verifier.includes("npm run db:migrate") &&
      !/docker compose down\s+-v|--volumes/u.test(p2Verifier),
  );
  check(
    "Scale soak harness records bounded GA evidence",
    scaleHarness.includes("p95HealthMs") &&
      scaleHarness.includes("maxQueueDepth") &&
      scaleHarness.includes("/api/internal/ga/evidence"),
  );
  check(
    "Recovery harness never deletes volumes or re-enrolls the Agent",
    recoveryHarness.includes("queue_backlog") &&
      recoveryHarness.includes("database_reconnect") &&
      !/docker compose down\s+-v|--volumes/u.test(recoveryHarness) &&
      !/\benroll(?:ment)?\b.*(?:--|token)|\benroll\s+/iu.test(recoveryHarness),
  );
}

const ux051Mode = process.argv.includes("--ux051");
if (ux051Mode) {
  const productAreas = await read("src/config/product-areas.ts");
  const incidentWorkbench = await read("src/features/incidents/components/incident-detail-workspace.tsx");
  const entityDrawer = await read("src/features/incidents/components/incident-entity-drawer.tsx");
  const detectionQueue = await read("src/features/alerts/alerts-workspace.tsx");
  const detectionQueueTable = await read("src/features/alerts/alerts-queue-table.tsx");
  const detectionContextRail = await read("src/features/alerts/alerts-context-rail.tsx");
  const settingsPanel = await read("src/features/settings/components/focused-settings-panel.tsx");
  const shellStore = await read("src/store/shell.store.ts");
  const appShell = await read("src/components/layout/app-shell.tsx");
  const uxCss = await read("src/styles/design-system.css");
  const uxCoreCss = await read("src/styles/design-system.css");
  const uxOperationalCss = await read("src/styles/design-system.css");
  const deviceWorkspace = await read("src/features/devices/components/device-inventory-workspace.tsx");
  const incidentActionDrawer = await read("src/features/incidents/components/incident-action-dialog.tsx");
  const incidentTimeline = await read("src/features/incidents/components/incident-timeline-sections.tsx");
  const updatesPage = await read("src/app/(platform)/updates/page.tsx");
  const huntingPage = await read("src/app/(platform)/soc/hunting/page.tsx");
  const exposurePage = await read("src/app/(platform)/soc/exposure/page.tsx");
  const statusTaxonomy = await read("src/config/status-taxonomy.ts");

  check(
    "0.51 SOC UX contract is retained",
    [
      "0.51.0-soc-ux-consolidation",
      "0.52.0-entity-exposure-graph",
      "0.55.0-enterprise-iam-platform",
      "0.56.0-unified-endpoint-identity-support",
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
      "0.63.3-a2-agent020-compatibility",
      "0.63.3-r8-dashboard-architecture-cleanup",
      "0.63.3-r10-reproducible-builds",
      "0.63.3-r11-persistence-normalization",
      "0.63.3-r12-production-runtime-closure",
      "0.63.3-r13.1-shell-navigation",
      "0.63.3-r13.5-product-language-states",
    ].includes(pkg.version),
  );
  check(
    "Primary navigation is task-driven into five product groups",
    ["Command", "SOC", "Assets", "Operations", "Administration"].every((label) =>
      workspaceRegistry.includes(`label: "${label}"`),
    ),
  );
  check(
    "Platform Health is the canonical readiness workspace",
    workspaceRegistry.includes('label: "Platform Health"') && workspaceRegistry.includes('href: "/platform-health"'),
  );
  check(
    "SOC context navigation exposes incidents/detections/hunting/exposure",
    ["Incidents", "Detections", "Hunting", "Exposure"].every((label) =>
      workspaceRegistry.includes(`label: "${label}"`),
    ),
  );
  check(
    "Assets context navigation consolidates devices/users/applications/network",
    ["Devices", "Users", "Applications", "Network"].every((label) => workspaceRegistry.includes(`label: "${label}"`)),
  );
  check(
    "Operations context navigation exposes support/control/policies/remediation",
    ["Support", "Endpoint Control", "Policies"].every((label) => workspaceRegistry.includes(`label: "${label}"`)) &&
      (workspaceRegistry.includes('label: "Updates"') || workspaceRegistry.includes('label: "Endpoint Remediation"')),
  );
  check(
    "Incident workbench has queue, story/timeline/graph/events and context rail",
    ["QueueRail", '"story"', '"timeline"', '"graph"', '"events"', "ContextRail"].every((value) =>
      incidentWorkbench.includes(value),
    ),
  );
  check(
    "Incident workbench keyboard shortcuts do not intercept form fields",
    incidentWorkbench.includes("input, textarea, select") && incidentWorkbench.includes('"1": "story"'),
  );
  check(
    "Incident entity context uses a focus-trapped drawer",
    entityDrawer.includes("IncidentEntityDrawer") && entityDrawer.includes("<Drawer"),
  );
  check(
    "Detection Queue uses canonical DataTable plus persistent context panel",
    detectionQueue.includes("<AlertsQueueTable") &&
      detectionQueue.includes("<AlertsContextRail") &&
      detectionQueueTable.includes("<DataTable<OperationalAlert>") &&
      detectionContextRail.includes("soc-context-panel"),
  );
  check(
    "Detection Queue exposes operational saved views without inventing unsupported confidence/MITRE fields",
    ["critical", "unassigned", "investigating", "recurring"].every((value) => detectionQueue.includes(`"${value}"`)) &&
      detectionQueue.includes("SavedViewBar") &&
      !detectionQueue.includes("confidence") &&
      !detectionQueue.includes("mitre"),
  );
  check(
    "Fleet inventory is table-first with visual analysis secondary",
    deviceWorkspace.indexOf("<DeviceDirectoryTable") < deviceWorkspace.indexOf("<FleetTopology") &&
      deviceWorkspace.includes("asset-visual-analysis"),
  );
  check(
    "Fleet inventory retains governed bulk/device actions",
    ["scan", "collect-logs", "flush-queue", "DeviceActionDialog"].every((value) => deviceWorkspace.includes(value)),
  );
  check(
    "Incident response uses a focus-trapped governed drawer",
    incidentActionDrawer.includes("<Drawer") &&
      incidentActionDrawer.includes("Governance boundary") &&
      incidentActionDrawer.includes("requestIncidentAction"),
  );
  check(
    "Incident timeline is compact chronological evidence rather than a card stack",
    incidentTimeline.includes("soc-timeline-row") &&
      incidentTimeline.includes("soc-timeline-track") &&
      incidentTimeline.includes("Actor or source"),
  );
  check(
    "Three analyst density modes are persisted",
    shellStore.includes('"comfortable" | "compact" | "dense"') && settingsPanel.includes('value: "dense"'),
  );
  check("App shell applies the persisted density class", appShell.includes("`density-${density}`"));
  check(
    "0.51 CSS is split into bounded ownership files",
    uxCss.includes("soc-ux-051-core.css") &&
      uxCss.includes("soc-ux-051-density.css") &&
      uxCss.includes("soc-ux-051-responsive.css") &&
      uxCss.includes("soc-ux-051-operational.css"),
  );
  check(
    "Operational CSS covers table-first assets and response drawer",
    uxOperationalCss.includes(".asset-directory-shell") &&
      uxOperationalCss.includes(".incident-response-drawer") &&
      uxOperationalCss.includes(".soc-incident-timeline"),
  );
  check(
    "SOC workspace uses compact operational header and three-column incident layout",
    uxCoreCss.includes(".soc-compact-header") && uxCoreCss.includes(".soc-workbench-layout"),
  );
  check(
    "Focused hunting/exposure/update routes reuse maintained services",
    (huntingPage.includes("getSocOverview") || huntingPage.includes("getDetectionEngineeringOverview")) &&
      (exposurePage.includes("getSocOverview") || exposurePage.includes("getExposureRemediationWorkspace")) &&
      (updatesPage.includes("getPlatformHealth") || updatesPage.includes("getRemediationWorkspace")),
  );
  check(
    "Unified status taxonomy is present",
    statusTaxonomy.includes("INCIDENT_WORKFLOW_LABELS") &&
      statusTaxonomy.includes("COMMAND_STATE_LABELS") &&
      statusTaxonomy.includes("HEALTH_STATE_LABELS"),
  );
  check(
    "0.51 UX remains presentation-only while 0.52 owns migration 012",
    pkg.version === "0.51.0-soc-ux-consolidation"
      ? !(await readdir(path.join(root, "database/migrations"))).some((entry) => entry.startsWith("012_"))
      : (await read("database/migrations/012_entity_exposure_graph.sql")).includes("soc_entity_criticality"),
  );
}

const graph052Mode = process.argv.includes("--graph052");
if (graph052Mode) {
  const migration012 = await read("database/migrations/012_entity_exposure_graph.sql");
  const graphTypes = await read("src/types/soc.ts");
  const graphEngineTypes = await read("src/components/shared/graph-engine-types.ts");
  const graphBuilder = await read("src/services/soc/entity-graph-builder.ts");
  const graphService = await read("src/services/soc/entity-graph.service.ts");
  const graphWorkspace = await read("src/features/soc/soc-entity-graph-workspace.tsx");
  const criticalityEditor = await read("src/features/soc/soc-entity-criticality-editor.tsx");
  const exposureWorkspace = await read("src/features/soc/soc-exposure-workspace.tsx");
  const incidentWorkspace = await read("src/features/incidents/components/incident-detail-workspace.tsx");
  const incidentService = await read("src/services/soc/incident.service.ts");
  const graphRoute = await read("src/app/api/soc/entity-graph/route.ts");
  const criticalityRoute = await read("src/app/api/soc/entity-criticality/route.ts");
  const graphCss = await read("src/styles/design-system.css");
  const apiContracts = await read("src/config/api-contracts.ts");

  check(
    "0.52 release version is Entity & Exposure Graph",
    [
      "0.52.0-entity-exposure-graph",
      "0.55.0-enterprise-iam-platform",
      "0.56.0-unified-endpoint-identity-support",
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
      "0.63.3-a2-agent020-compatibility",
      "0.63.3-r8-dashboard-architecture-cleanup",
      "0.63.3-r10-reproducible-builds",
      "0.63.3-r11-persistence-normalization",
      "0.63.3-r12-production-runtime-closure",
      "0.63.3-r13.1-shell-navigation",
      "0.63.3-r13.5-product-language-states",
    ].includes(pkg.version),
  );
  check(
    "Migration 012 is additive and stores only criticality",
    migration012.includes("create table if not exists soc_entity_criticality") &&
      !/drop table|truncate table|delete from/iu.test(migration012),
  );
  check(
    "Migration 012 separates criticality from risk",
    migration012.includes("criticality in ('tier0','tier1','tier2','tier3','unclassified')") &&
      !migration012.includes("risk_score"),
  );
  check(
    "Migration 012 adds entity lookup indexes over retained telemetry",
    [
      "telemetry_events_user_time_idx",
      "telemetry_events_process_entity_idx",
      "telemetry_events_file_entity_idx",
      "telemetry_events_destination_entity_idx",
    ].every((value) => migration012.includes(value)),
  );
  check(
    "Graph model includes user/device/process/file/IP/domain/software/vulnerability",
    ["user", "device", "process", "file", "ip", "domain", "software", "vulnerability"].every((value) =>
      graphTypes.includes(`\"${value}\"`),
    ),
  );
  check(
    "Shared graph engine recognizes new entity shapes",
    ["process", "ip", "domain", "software", "vulnerability"].every((value) =>
      graphEngineTypes.includes(`\"${value}\"`),
    ),
  );
  check(
    "Graph nodes carry independent risk and criticality",
    graphTypes.includes("riskScore") && graphTypes.includes("criticalitySource"),
  );
  check(
    "Graph edges distinguish observed, inventory and exposure evidence",
    ["observed", "inventory", "exposure"].every((value) => graphTypes.includes(`\"${value}\"`)),
  );
  check(
    "Attack paths distinguish observed chain from exposure candidate",
    graphTypes.includes("observed_chain") && graphTypes.includes("exposure_candidate"),
  );
  check(
    "Builder uses normalized telemetry v2 entities without content capture",
    graphBuilder.includes("entityIds") &&
      graphBuilder.includes("process?.userSidHash") &&
      graphBuilder.includes("file?.sha256") &&
      !graphBuilder.includes("commandLine"),
  );
  check(
    "Builder links process lineage, files and destinations",
    ["spawned", "touched", "connected", "resolved_to"].every((value) => graphBuilder.includes(`\"${value}\"`)),
  );
  check(
    "Builder links exact inventory and provider exposure",
    graphBuilder.includes("installed_on") &&
      graphBuilder.includes("affects") &&
      graphBuilder.includes("exposure.assessment.findings"),
  );
  check(
    "Criticality targets require explicit Tier 0 or Tier 1 classification",
    graphBuilder.includes('criticalitySource === "explicit"') && graphBuilder.includes('["tier0", "tier1"]'),
  );
  check("Exposure candidates never claim exploitation", graphBuilder.includes("this is not proof of exploitation"));
  check(
    "Attack-path traversal is bounded",
    graphBuilder.includes("current.edgeIds.length >= 5") && graphBuilder.includes("slice(0, 30)"),
  );
  check(
    "Entity graph node count is bounded",
    graphService.includes("Math.min(value, 400)") && graphService.includes("limit 3500"),
  );
  check(
    "Global entity graph uses scoped PostgreSQL evidence",
    graphService.includes("from telemetry_events") && graphService.includes("tenant_id=${scope.tenantId}"),
  );
  check(
    "Incident graph is scoped by event/causality/device/user context",
    ["eventIds", "causalityId", "deviceId", "userId"].every((value) => graphService.includes(value)),
  );
  check(
    "Criticality changes are tenant-scoped and audited",
    graphService.includes("soc_entity_criticality") &&
      graphService.includes("soc.entity.criticality.updated") &&
      graphService.includes("auditAgentControlPlaneEvent"),
  );
  check(
    "Criticality mutation has dedicated permission",
    rbac.includes('"exposure.criticality.manage"') &&
      criticalityRoute.includes('authorizeApi("exposure.criticality.manage", request)'),
  );
  check("Entity graph read API requires SOC view permission", graphRoute.includes('authorizeApi("soc.view", request)'));
  check(
    "API contracts expose entity graph and criticality",
    apiContracts.includes("entityGraph") && apiContracts.includes("entityCriticality"),
  );
  check(
    "SOC navigation exposes Entity Graph",
    workspaceRegistry.includes('label: "Entity Graph"') && workspaceRegistry.includes('href: "/soc/entity-graph"'),
  );
  check(
    "Entity Graph workspace exposes time windows, attack paths and criticality",
    ["6, 24, 72, 168", "Attack paths", "SocEntityCriticalityEditor", "UnifiedGraphEngine"].every((value) =>
      graphWorkspace.includes(value),
    ),
  );
  check(
    "Criticality editor states that risk is independent",
    criticalityEditor.includes("Risk") && criticalityEditor.includes("independent"),
  );
  check(
    "Exposure workspace surfaces criticality-aware paths",
    (exposureWorkspace.includes("Criticality-aware attack paths") ||
      exposureWorkspace.includes("Evidence & attack-path context")) &&
      (exposureWorkspace.includes("not proof") || exposureWorkspace.includes("Not exploitation claims")),
  );
  check(
    "Incident Workbench consumes entity exposure graph",
    incidentWorkspace.includes("entityGraph") && incidentWorkspace.includes("Incident entity & exposure graph"),
  );
  check(
    "Incident service enriches existing workspace without replacing causality views",
    incidentService.includes("getIncidentEntityExposureGraph") &&
      incidentService.includes("getInvestigationTimeline") &&
      incidentService.includes("getInvestigationGraph"),
  );
  check(
    "0.52 graph styling includes responsive and forced-colors states",
    /@media\s*\(max-width:\s*1100px\)/.test(graphCss) && /forced-colors:\s*active/.test(graphCss),
  );
  check(
    "0.52 does not add a SOAR, AI analyst or cross-platform Agent contract",
    !graphBuilder.includes("playbook") &&
      !graphService.includes("@/services/ai") &&
      !graphService.includes("AI") &&
      !migration012.includes("automation"),
  );
}

const iam055Mode = process.argv.includes("--iam055");
if (iam055Mode) {
  const migration013 = await read("database/migrations/013_enterprise_iam_platform.sql");
  const runtimeGrants = await read("database/runtime-role-grants.sql");
  const oidc = await read("src/lib/auth/oidc.ts");
  const oidcFlowHelpers = await read("src/lib/auth/oidc-flow-helpers.ts");
  const oidcProvider = await read("src/lib/auth/oidc-provider.ts");
  const oidcToken = await read("src/lib/auth/oidc-token.ts");
  const providerAuth = await read("src/lib/auth/provider.ts");
  const loginUi = await read("src/features/auth/components/login-experience.tsx");
  const scimAuth = await read("src/lib/auth/scim.ts");
  const scimService = await read("src/services/iam/scim.service.ts");
  const scimConfig = await read("src/app/scim/v2/ServiceProviderConfig/route.ts");
  const scimSchemas = await read("src/app/scim/v2/Schemas/route.ts");
  const scimGroupRoute = await read("src/app/scim/v2/Groups/[id]/route.ts");
  const rls = await read("src/repositories/postgres-insider-risk/rls.ts");
  const dbClient = await read("src/repositories/postgres-insider-risk/client.ts");
  const sessionStore = await read("src/repositories/postgres-insider-risk/session-store.ts");
  const auditService = await read("src/services/soc/audit.service.ts");
  const platform = await read("src/services/platform/enterprise-platform.service.ts");
  const backup = await read("BACKUP-DATABASE.ps1");
  const restoreTest = await read("TEST-RESTORE-DATABASE.ps1");
  const restore = await read("RESTORE-DATABASE.ps1");
  const rollback = await read("ROLLBACK-RESTORE-DATABASE.ps1");
  const iamEnv = await read(".env.production.example");
  const migrationEnv = await read("deployment/migration.env.example");
  const iamDocker = await read("docker-compose.yml");

  check(
    "0.55 release version is Enterprise IAM & Platform",
    [
      "0.55.0-enterprise-iam-platform",
      "0.56.0-unified-endpoint-identity-support",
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
      "0.63.3-a2-agent020-compatibility",
      "0.63.3-r8-dashboard-architecture-cleanup",
      "0.63.3-r10-reproducible-builds",
      "0.63.3-r11-persistence-normalization",
      "0.63.3-r12-production-runtime-closure",
      "0.63.3-r13.1-shell-navigation",
      "0.63.3-r13.5-product-language-states",
    ].includes(pkg.version),
  );
  check(
    "Migration 013 creates canonical IAM directory",
    migration013.includes("iam_users") &&
      migration013.includes("iam_groups") &&
      migration013.includes("iam_group_memberships"),
  );
  check(
    "OIDC transaction state is durable and expiring",
    migration013.includes("oidc_auth_transactions") &&
      migration013.includes("expires_at") &&
      migration013.includes("consumed_at"),
  );
  check(
    "OIDC uses Authorization Code + PKCE",
    oidc.includes('response_type", "code"') &&
      oidc.includes('code_challenge_method", "S256"') &&
      oidc.includes("code_verifier"),
  );
  check(
    "OIDC validates state and nonce",
    oidc.includes("state_hash") && oidc.includes("nonce_hash") && oidcToken.includes("OIDC nonce validation failed"),
  );
  check(
    "OIDC discovers provider metadata and JWKS",
    oidcProvider.includes("/.well-known/openid-configuration") &&
      oidcProvider.includes("jwks_uri") &&
      oidcToken.includes("createPublicKey"),
  );
  check(
    "OIDC validates issuer audience expiry and authorized party",
    [
      "issuer validation failed",
      "audience validation failed",
      "ID token expired",
      "authorized-party validation failed",
    ].every((value) => oidcToken.includes(value)),
  );
  check(
    "OIDC supports confidential client auth without weakening PKCE",
    oidc.includes('code_challenge_method", "S256"') &&
      oidcFlowHelpers.includes("client_secret_basic") &&
      oidcFlowHelpers.includes("client_secret_post") &&
      oidcFlowHelpers.includes('method !== "none"'),
  );
  check(
    "OIDC requires verified email by default",
    oidc.includes("REQUIRE_EMAIL_VERIFIED") && oidc.includes("email must be verified"),
  );
  check(
    "OIDC role mapping defaults to employee",
    oidcFlowHelpers.includes("DEFAULT_ROLE") && oidcFlowHelpers.includes('"employee"'),
  );
  check(
    "Local password auth is explicit break-glass only",
    providerAuth.includes('LOCAL_AUTH_BREAK_GLASS_ENABLED !== "true"') &&
      iamEnv.includes('LOCAL_AUTH_BREAK_GLASS_ENABLED="false"'),
  );
  check(
    "Login UI exposes live SSO only when configured",
    loginUi.includes("authCapabilities.oidcEnabled") && loginUi.includes("/api/auth/oidc/start"),
  );
  check(
    "Legacy local demo identity list is removed",
    !loginUi.includes("Local operator accounts") && !loginUi.includes("demo-identity-list"),
  );
  check(
    "SCIM bearer credentials are digest-only",
    scimAuth.includes("sha256") && iamEnv.includes("SCIM_TOKENS_JSON") && !iamEnv.includes("SCIM_BEARER_TOKEN="),
  );
  check(
    "SCIM supports users groups patch and deprovisioning",
    scimService.includes("createUser") &&
      scimService.includes("patchUser") &&
      scimService.includes("patchGroup") &&
      scimGroupRoute.includes("deleteIamGroup"),
  );
  check(
    "SCIM ETags use If-Match concurrency",
    scimAuth.includes("parseIfMatch") &&
      scimService.includes("IamVersionConflictError") &&
      scimConfig.includes("etag: { supported: true }"),
  );
  check(
    "SCIM advertises only implemented bulk/sort behavior",
    scimConfig.includes("bulk: { supported: false") && scimConfig.includes("sort: { supported: false"),
  );
  check(
    "SCIM schema discovery exposes attribute metadata",
    scimSchemas.includes('name: "userName"') &&
      scimSchemas.includes('name: "members"') &&
      !scimSchemas.includes("attributes: []"),
  );
  check(
    "SCIM provisioning tokens are tenant scoped",
    ["tenantId", "organizationId", "environmentId"].every((value) => scimAuth.includes(value)),
  );
  check(
    "RLS helper uses transaction-local scope",
    rls.includes("set_config('app.tenant_id'") && rls.includes(", true)"),
  );
  check(
    "IAM session and audit boundary uses FORCE RLS",
    migration013.includes("FORCE ROW LEVEL SECURITY") &&
      migration013.includes("insideer_session_policy") &&
      migration013.includes("insideer_audit_scope_policy"),
  );
  check(
    "RLS predicate fails closed without scope",
    migration013.includes("nullif(current_setting('app.tenant_id', true), '')"),
  );
  check(
    "Application runtime requires a dedicated database URL in production",
    dbClient.includes("DATABASE_RUNTIME_URL") &&
      dbClient.includes('process.env.NODE_ENV === "production"') &&
      dbClient.includes("DATABASE_RUNTIME_URL is required"),
  );
  check(
    "Runtime DB grants require NOSUPERUSER/NOBYPASSRLS deployment role",
    runtimeGrants.includes("insideer_runtime") &&
      runtimeGrants.includes("grant pg_monitor") &&
      iamEnv.includes("DATABASE_RUNTIME_URL"),
  );
  check("Auth session lookup remains token-bound under RLS", sessionStore.includes("withSessionTokenRls"));
  check("Security audit access remains tenant scoped", auditService.includes("withRlsScope"));
  check(
    "Platform status verifies runtime role and replication posture",
    platform.includes("rolsuper") &&
      platform.includes("rolbypassrls") &&
      platform.includes("pg_stat_replication") &&
      platform.includes("pg_is_in_recovery"),
  );
  check(
    "Backup uses PostgreSQL custom format plus SHA-256 receipt",
    backup.includes("pg_dump") && backup.includes("-Fc") && backup.includes("SHA256"),
  );
  check(
    "Restore test uses isolated template0 database",
    restoreTest.includes("insideer_eye_restore_test_") &&
      restoreTest.includes("template0") &&
      restoreTest.includes("schema_migrations"),
  );
  check(
    "Restore requires test restore and safety backup before promotion",
    restore.includes("TEST-RESTORE-DATABASE.ps1") &&
      restore.includes("BACKUP-DATABASE.ps1") &&
      restore.includes("ConfirmDataReplacement"),
  );
  check(
    "Restore retains rollback database and attempts automatic rollback",
    restore.includes("insideer_eye_pre_restore_") &&
      restore.includes("Attempting automatic rollback") &&
      rollback.includes("ConfirmRollback"),
  );
  check(
    "Backup and restore tooling never removes Docker volumes",
    ![backup, restoreTest, restore, rollback].some((source) => /docker compose down\s+-v|--volumes/iu.test(source)),
  );
  check(
    "Production config separates owner and runtime DB credentials",
    migrationEnv.includes('DATABASE_URL="REPLACE_DATABASE_OWNER_URL"') &&
      iamEnv.includes('DATABASE_RUNTIME_URL="REPLACE_DATABASE_RUNTIME_URL"') &&
      !iamEnv.includes('DATABASE_URL="REPLACE_DATABASE_OWNER_URL"'),
  );
  check("Docker image version retains Enterprise lineage", iamDocker.includes(pkg.version));
  check(
    "No plaintext LocalAccount password type remains",
    !(await read("src/types/auth.ts")).includes("type LocalAccount"),
  );
}

if (failures.length) {
  console.error(`P1 SOC source audit failed (${failures.length}):`);
  failures.forEach((failure) => console.error(`- ${failure}`));
  process.exit(1);
}
console.log(`P1 SOC source audit passed (${checks.length}/${checks.length}).`);
checks.forEach((item) => console.log(`PASS  ${item}`));
