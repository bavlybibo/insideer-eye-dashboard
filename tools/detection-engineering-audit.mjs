import { readFile } from "node:fs/promises";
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
const migration = await read("database/migrations/015_detection_engineering_hunt_to_rule.sql");
const types = await read("src/types/detection-engineering.ts");
const schema = await read("src/schemas/detection-engineering.schema.ts");
const huntService = await read("src/services/agent-hunting.service.ts");
const shared = await read("src/services/soc/detection-rule-shared.ts");
const ruleService = await read("src/services/soc/detection-rule.service.ts");
const ruleRepository = await read("src/repositories/soc/detection-rule.repository.ts");
const runner = await read("src/services/soc/detection-rule-runner.service.ts");
const scheduler = await read("src/app/api/internal/hunts/scheduled/run/route.ts");
const runnerProcess = await read("runtime/scheduled-hunt-runner.mjs");
const listRoute = await read("src/app/api/soc/detection-rules/route.ts");
const detailRoute = await read("src/app/api/soc/detection-rules/[ruleId]/route.ts");
const actionsRoute = await read("src/app/api/soc/detection-rules/[ruleId]/actions/route.ts");
const workspace = await read("src/features/soc/detection-engineering-workspace.tsx");
const client = await read("src/features/soc/detection-engineering-client.tsx");
const studio = await read("src/features/soc/hunt-query-studio.tsx");
const huntResults = await read("src/features/soc/hunt-result-workspace.tsx");
const rulesPanel = await read("src/features/soc/detection-rules-panel.tsx");
const detectionsPage = await read("src/app/(platform)/soc/detections/page.tsx");
const huntingPage = await read("src/app/(platform)/soc/hunting/page.tsx");
const registry = await read("src/config/workspace-registry.ts");
const rbac = await read("src/config/rbac.ts");
const authTypes = await read("src/types/auth.ts");
const generator = await read("scripts/generate-openapi.mjs");

check(
  "0.58 detection-engineering contract is retained",
  [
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
  "quality chain includes detection engineering audit",
  pkg.scripts?.["verify:quality"]?.includes("detection058:audit"),
);
check("migration 015 is additive", !/drop\s+(table|column|schema)|truncate\s+/i.test(migration));
for (const table of [
  "detection_rules",
  "detection_rule_versions",
  "detection_rule_backtests",
  "detection_rule_runs",
  "detection_rule_emissions",
]) {
  check(`migration creates ${table}`, migration.includes(`create table if not exists ${table}`));
}
check(
  "rule lifecycle is constrained in storage",
  ["draft", "validated", "testing", "enabled", "disabled", "deprecated"].every((state) =>
    migration.includes(`'${state}'`),
  ),
);
check(
  "rule health is constrained in storage",
  ["healthy", "no_data", "query_failing", "excessive_volume", "never_triggered"].every((state) =>
    migration.includes(`'${state}'`),
  ),
);
check("database enforces a 150-alert ceiling", migration.includes("max_alerts_per_run between 1 and 150"));
check(
  "enabled due rules have a scheduler index",
  migration.includes("where state='enabled'") && migration.includes("next_run_at"),
);
check(
  "protected detection rule/evidence tables use FORCE RLS",
  migration.includes("ALTER TABLE %I FORCE ROW LEVEL SECURITY") &&
    migration.includes("insideer_scope_matches") &&
    migration.includes("detection_rule_runs") &&
    migration.includes("detection_rule_emissions"),
);
check(
  "emission memory is documented as non-source telemetry",
  migration.includes("Suppression/deduplication memory") && migration.includes("not source telemetry"),
);

for (const state of ["draft", "validated", "testing", "enabled", "disabled", "deprecated"])
  check(`type lifecycle exposes ${state}`, types.includes(`"${state}"`));
for (const health of ["healthy", "no_data", "query_failing", "excessive_volume", "never_triggered"])
  check(`type health exposes ${health}`, types.includes(`"${health}"`));
check(
  "rule contract carries owner and version",
  types.includes("ownerId: string") && types.includes("currentVersion: number"),
);
check("rule contract carries MITRE mapping", types.includes("mitreTechniques") && types.includes("mitreTactics"));
check(
  "rule contract carries threshold, suppression and dedup",
  types.includes("thresholdCount") && types.includes("suppressionMinutes") && types.includes("deduplicationFields"),
);
check(
  "rule contract carries exceptions and evidence fields",
  types.includes("exceptions: DetectionRuleException[]") && types.includes("evidenceFields: string[]"),
);
check(
  "rule health retains runtime evidence",
  types.includes("lastRunDurationMs") && types.includes("lastRunMatchCount") && types.includes("lastError"),
);
check("backtest retains devices and users", types.includes("distinctDevices") && types.includes("distinctUsers"));

check("schema bounds schedule", schema.includes("min(5).max(10080)"));
check("schema bounds lookback to retained horizon", schema.includes("min(1).max(168)"));
check("schema bounds alert cap to 150", schema.includes("max(150)"));
check("schema validates MITRE technique IDs", schema.includes("/^T\\d{4}(?:\\.\\d{3})?$/"));
check("schema validates MITRE tactic IDs", schema.includes("/^TA\\d{4}$/"));
check(
  "lookback must cover schedule interval",
  schema.includes("Lookback must cover at least one scheduled execution interval"),
);
check("version edits require change summary", schema.includes("changeSummary") && schema.includes("min(3).max(500)"));
check(
  "Zod 4 update schema partials the unrefined config object",
  schema.includes("detectionRuleConfigObjectSchema") && schema.includes("detectionRuleConfigObjectSchema.partial()"),
);
check(
  "Zod 4 refined config schema is never partialed directly",
  !schema.includes("detectionRuleConfigSchema.partial()"),
);

check(
  "hunting projection exposes DeviceId and UserId",
  huntService.includes("EndpointEvents:") && huntService.includes('"DeviceId", "UserId"'),
);
check(
  "shared validation requires an observed timestamp",
  shared.includes("Detection rules must project a timestamp field"),
);
check(
  "shared validation requires an evidence anchor",
  shared.includes("Detection rules must project an evidence anchor"),
);
check(
  "shared validation rejects hidden entity/evidence/dedup fields",
  shared.includes("must project fields used for entities, evidence or deduplication"),
);
check(
  "exceptions support expiry",
  shared.includes("exception.expiresAt") && shared.includes("new Date(exception.expiresAt)"),
);
check(
  "thresholding happens after exceptions",
  shared.indexOf("const eligible") < shared.indexOf("values.length >= rule.thresholdCount"),
);
check(
  "deduplication has deterministic fallback",
  shared.includes("fallbackDedupFields") && shared.includes("groupingKey"),
);
check(
  "backtest detects excessive volume before production",
  shared.includes("groups.length > rule.maxAlertsPerRun") && shared.includes("backtestHealth"),
);
check(
  "backtest entity counts reflect threshold-matched groups",
  shared.includes("const matchedRows = groups.flatMap") && shared.includes("distinctDevices: new Set(matchedRows"),
);
check(
  "emission fingerprint is deterministic",
  shared.includes('createHash("sha256")') && shared.includes("ruleId}|${groupKey"),
);
check(
  "suppression fingerprint is version-specific",
  shared.includes("suppressionFingerprint") &&
    shared.includes("ruleVersion") &&
    runner.includes("suppressionFingerprint(rule.id, rule.currentVersion"),
);

check("rule creation always starts draft", ruleService.includes('state: "draft"'));
check(
  "rule creation retains source-hunt provenance",
  ruleService.includes("sourceHuntId") && ruleService.includes("Source hunt is not visible"),
);
check(
  "source-hunt provenance cannot claim a different query",
  ruleService.includes("canonicalJson(sourceHunt.query)") &&
    ruleService.includes("Source-hunt provenance must match the promoted detection query"),
);
check(
  "material rule edits create a new immutable version",
  ruleService.includes("currentVersion: current.currentVersion + (configChanged ? 1 : 0)") &&
    ruleService.includes("if (configChanged)") &&
    ruleService.includes("repository.recordVersion") &&
    ruleRepository.includes("recordVersionTx"),
);
check(
  "metadata-only edits do not invalidate detection logic version",
  ruleService.includes("metadataChanged") && ruleService.includes("soc.detection_rule.metadata.updated"),
);
check(
  "owner reassignment requires an active detection-visible IAM account",
  ruleService.includes("findIamUserById") &&
    ruleService.includes('hasPermission(owner.role, "detections.view")') &&
    ruleService.includes("Detection rule owner must be an active account"),
);
check(
  "rule edits use optimistic version conflict protection",
  ruleService.includes("DetectionRuleVersionConflictError") &&
    ruleService.includes("input.expectedVersion") &&
    schema.includes("expectedVersion"),
);
check(
  "rule write path is FORCE-RLS scoped",
  ruleService.includes("withDetectionRuleTransaction") &&
    ruleRepository.includes("withRlsScope") &&
    ruleRepository.includes("loadRuleTx"),
);
check(
  "validation and backtest are tied to current rule version",
  ruleService.includes("lastValidatedVersion") && ruleService.includes("lastBacktestVersion"),
);
check(
  "material edits invalidate production validation",
  ruleService.includes("Material rule edit requires re-validation") &&
    ruleService.includes('current.state === "enabled" ? "disabled" : "draft"'),
);
check(
  "backtest uses bounded hunting engine",
  ruleService.includes("runHuntingQuery") && ruleService.includes("Math.min(windowHours ?? rule.lookbackHours, 168)"),
);
check(
  "backtest persists match/device/user counts",
  ruleService.includes("distinctDevices: evaluation.distinctDevices") &&
    ruleService.includes("distinctUsers: evaluation.distinctUsers"),
);
check("test requires validation", ruleService.includes("Validate the current rule version before testing it"));
check(
  "enable requires validation and backtest",
  ruleService.includes("Validate the current rule version before enabling it") &&
    ruleService.includes("Backtest the current rule version before enabling it"),
);
check(
  "bad rule health blocks enablement",
  ruleService.includes("Rule health blocks enablement") && ruleService.includes("excessive_volume"),
);
check("deprecated rules are immutable", ruleService.includes("Deprecated rules are immutable"));
check(
  "server enforces lifecycle transition matrix",
  ruleService.includes("allowedLifecycleActions") &&
    ruleService.includes("Action ${action} is not allowed") &&
    ruleService.includes('enable: ["testing", "disabled"]'),
);
check(
  "rule detail returns versions, backtests and runs",
  ruleService.includes("loadDetectionRuleDetailRecords") &&
    ruleRepository.includes("versions:") &&
    ruleRepository.includes("backtests:") &&
    ruleRepository.includes("runs:"),
);

check(
  "scheduler discovery index is minimal metadata only",
  migration.includes("create table if not exists detection_rule_schedule_index") &&
    migration.includes("Minimal internal scheduler discovery metadata only") &&
    !/create table if not exists detection_rule_schedule_index[\s\S]*?record jsonb/i.test(
      migration.match(
        /create table if not exists detection_rule_schedule_index[\s\S]*?create index if not exists detection_rule_schedule_due_idx/,
      )?.[0] ?? "",
    ),
);
check(
  "scheduler index carries bounded execution lease metadata",
  migration.includes("lease_id text") &&
    migration.includes("lease_until timestamptz") &&
    migration.includes("rule_version integer"),
);
check(
  "scheduler claims due metadata with SKIP LOCKED",
  runner.includes("from detection_rule_schedule_index") && runner.includes("for update skip locked"),
);
check(
  "scheduler advances next run in the discovery index",
  runner.includes("update detection_rule_schedule_index") && runner.includes("next_run_at="),
);
check(
  "scheduler prevents overlapping runs with expiring leases",
  runner.includes("DETECTION_RUN_LEASE_MINUTES") &&
    runner.includes("lease_until is null or lease_until <= now()") &&
    runner.includes("lease_id=${leaseId}"),
);
check(
  "runner cancels remaining emission after lifecycle/version/lease change",
  runner.includes("executionLeaseStillValid") &&
    runner.includes("cancelledDuringEmission") &&
    runner.includes("remaining output was discarded"),
);
check(
  "rule writes synchronize scheduler metadata",
  ruleRepository.includes("syncScheduleIndexTx") &&
    ruleRepository.includes("insert into detection_rule_schedule_index"),
);
check(
  "runtime updates synchronize scheduler metadata",
  runner.includes("persistRuntimeIfCurrent") &&
    runner.includes("withDetectionRuleTransaction") &&
    ruleRepository.includes("syncScheduleIndexTx"),
);
check(
  "runner re-enters FORCE RLS after scheduler claim",
  runner.includes("from detection_rule_schedule_index") &&
    runner.includes("withRlsScope") &&
    runner.includes("scopedRule"),
);
check(
  "runtime applies persistent suppression",
  runner.includes("detection_rule_emissions") && runner.includes("shouldSuppress"),
);
check(
  "excessive volume emits no alerts before auto-disable",
  runner.indexOf("if (evaluation.excessive)") < runner.indexOf("for (const group of evaluation.groups)"),
);
check(
  "excessive volume auto-disables rule",
  runner.includes('state: "disabled"') &&
    runner.includes('health: "excessive_volume"') &&
    runner.includes("auto_disabled_volume"),
);
check(
  "generated detection preserves rule/version provenance",
  runner.includes("detectionRuleId: rule.id") && runner.includes("detectionRuleVersion: rule.currentVersion"),
);
check(
  "generated detection preserves MITRE evidence",
  runner.includes("mitreTechniques: rule.mitreTechniques") && runner.includes("mitreTactics: rule.mitreTactics"),
);
check(
  "generated detection explicitly derives from observed evidence",
  runner.includes("derivedFromProviderObservedEvidence: true"),
);
check(
  "scheduled detection hunting is audited as system execution",
  runner.includes("system:soc-scheduler") &&
    runner.includes('rule.sourceHuntId, "system"') &&
    huntService.includes('actorType: "user" | "system"'),
);
check(
  "detection engine does not auto-execute response actions",
  !/createAgentCommand|createResponseAction|actions\.execute/.test(runner),
);
check("runtime failure becomes query_failing health", runner.includes('health: "query_failing"'));

check(
  "internal scheduler runs hunts and detection rules together",
  scheduler.includes("runDueHuntingSchedules") && scheduler.includes("runDueDetectionRules"),
);
check("scheduler process reports combined work", runnerProcess.includes("scheduler.cycle_completed") && runnerProcess.includes("huntsAndRules"));
check(
  "detection list/create API separates view and manage",
  listRoute.includes('authorizeApi("detections.view"') && listRoute.includes('authorizeApi("detections.manage"'),
);
check(
  "rule detail/update API separates view and manage",
  detailRoute.includes('authorizeApi("detections.view"') && detailRoute.includes('authorizeApi("detections.manage"'),
);
check("rule action API requires detection management", actionsRoute.includes('authorizeApi("detections.manage"'));
check(
  "RBAC defines detections view/manage",
  authTypes.includes('"detections.view"') &&
    authTypes.includes('"detections.manage"') &&
    rbac.includes('"detections.manage"'),
);

check(
  "Detection Lab and Hunting routes mount their canonical workspaces",
  detectionsPage.includes("DetectionEngineeringWorkspace") &&
    detectionsPage.includes("getDetectionEngineeringOverview") &&
    huntingPage.includes("HuntWorkbench") &&
    huntingPage.includes("getDetectionEngineeringOverview"),
);
check("Hunting navigation describes rule engineering", registry.includes("backtesting and detection rule engineering"));
check(
  "workspace exposes Hunt to Rule product flow",
  workspace.includes("DetectionEngineeringClient") &&
    client.includes('label: "Hunt Studio"') &&
    client.includes('label: "Detection Rules"') &&
    client.includes('label: "Validate"') &&
    studio.includes("Create draft detection") &&
    studio.includes("Validate and backtest it before enablement"),
);
check(
  "client exposes Hunt Studio, Detection Rules and Rule Runs",
  ["Hunt Studio", "Detection Rules", "Rule Runs"].every((value) => client.includes(value)),
);
check(
  "query studio requires current and complete query evidence before promotion",
  studio.includes("resultQueryKey") &&
    studio.includes("resultIsCurrent") &&
    studio.includes("The query changed after the inspected run") &&
    studio.includes('result?.coverage.completeness !== "complete"'),
);
check(
  "query results support entity pivots",
  huntResults.includes('field === "DeviceId"') && huntResults.includes('field === "UserId"'),
);
check(
  "query studio supports saved-hunt provenance",
  studio.includes("sourceHuntId") && studio.includes("Rule provenance"),
);
check(
  "query studio creates drafts only",
  studio.includes("Create draft detection") && studio.includes("Validate and backtest it before enablement"),
);
check("rule panel sends expected version on edits", rulesPanel.includes("expectedVersion: current.currentVersion"));
check(
  "rule panel exposes complete lifecycle actions",
  ["Validate", "Backtest 7d", "Test", "Enable", "Disable", "Deprecate"].every((value) => rulesPanel.includes(value)),
);
check(
  "rule panel surfaces seven-day backtest metrics",
  rulesPanel.includes("distinctDevices") && rulesPanel.includes("distinctUsers") && rulesPanel.includes("Backtest 7d"),
);
check(
  "rule panel surfaces version history",
  rulesPanel.includes("Version history") && rulesPanel.includes("changeSummary"),
);
check(
  "rule panel exposes health and last-run evidence",
  rulesPanel.includes("lastRunDurationMs") && rulesPanel.includes("lastError") && rulesPanel.includes("healthLabel"),
);
check(
  "rule panel exposes MITRE/noise controls/exceptions",
  rulesPanel.includes("MITRE techniques") &&
    rulesPanel.includes("Noise controls") &&
    rulesPanel.includes("Exceptions JSON"),
);
check(
  "rule edits synchronize query time range with lookback",
  rulesPanel.includes("timeRangeHours: edit.lookbackHours"),
);

check("OpenAPI generator maps detection rule create schema", generator.includes("DetectionRuleCreateInput"));
check("OpenAPI generator maps detection rule update schema", generator.includes("DetectionRuleUpdateInput"));
check("OpenAPI generator maps detection rule action schema", generator.includes("DetectionRuleActionInput"));

console.log(`\n${passed}/${passed + failures.length} Detection Engineering 0.58 checks passed.`);
if (failures.length) {
  console.error("\nDetection Engineering audit failed:\n- " + failures.join("\n- "));
  process.exit(1);
}
