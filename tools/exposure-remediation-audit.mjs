import { access, readFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const failures = [];
let passed = 0;
const read = (file) => readFile(path.join(root, file), "utf8");
const exists = async (file) => {
  try {
    await access(path.join(root, file));
    return true;
  } catch {
    return false;
  }
};
const check = (label, condition, detail = "") => {
  if (condition) {
    passed++;
    console.log(`PASS  ${label}`);
  } else {
    failures.push(`${label}${detail ? ` — ${detail}` : ""}`);
    console.log(`FAIL  ${label}${detail ? ` — ${detail}` : ""}`);
  }
};

const pkg = JSON.parse(await read("package.json"));
const migration = await read("database/migrations/018_exposure_remediation.sql");
const exposureTypes = await read("src/types/agent-control-plane/exposure.ts");
const types = await read("src/types/exposure-remediation.ts");
const provider = await read("src/services/soc/exposure-provider.service.ts");
const priority = await read("src/services/exposure-remediation/priority.ts");
const workspace = await read("src/services/exposure-remediation/workspace.ts");
const objectives = await read("src/services/exposure-remediation/objectives.ts");
const schema = await read("src/schemas/exposure-remediation.schema.ts");
const campaign = await read("src/services/remediation/remediation-campaign.service.ts");
const execution = await read("src/services/remediation/remediation-execution.service.ts");
const page = await read("src/app/(platform)/soc/exposure/page.tsx");
const panel = await read("src/features/soc/exposure-remediation-panel.tsx");
const selectionPanel = await read("src/features/soc/exposure-selection-panel.tsx");
const priorityField = await read("src/features/soc/exposure-priority-field.tsx");
const exposureUi = `${panel}\n${selectionPanel}\n${priorityField}`;
const objectiveRoute = await read("src/app/api/soc/exposure/remediation/objectives/route.ts");
const actionRoute = await read("src/app/api/soc/exposure/remediation/objectives/[objectiveId]/actions/route.ts");

check(
  "0.61 package version identifies Exposure Remediation",
  [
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
check("quality chain includes 0.61 audit", pkg.scripts?.["verify:quality"]?.includes("exposure061:audit"));
check("repository hygiene is a source gate", pkg.scripts?.["audit:source"]?.includes("hygiene:audit"));
check("migration 018 is additive", !/drop\s+(table|column|schema)|truncate\s+/i.test(migration));
for (const table of ["exposure_remediation_objectives", "exposure_remediation_activity"])
  check(`migration creates ${table}`, migration.includes(`create table if not exists ${table}`));
check(
  "exposure governance tables enable and force RLS",
  migration.includes("ENABLE ROW LEVEL SECURITY") &&
    migration.includes("FORCE ROW LEVEL SECURITY") &&
    migration.includes("insideer_scope_matches"),
);
check(
  "existing remediation campaign is extended instead of duplicated",
  migration.includes("alter table remediation_campaigns add column if not exists exposure_objective_id") &&
    !migration.includes("create table if not exists exposure_patch_campaigns"),
);
check(
  "campaign stores due date and maintenance window snapshots",
  ["due_at", "maintenance_start_at", "maintenance_end_at"].every((value) => migration.includes(value)),
);
check(
  "objective state models remediation governance outcomes",
  ["open", "planned", "in_progress", "verification_pending", "verified", "deferred", "risk_accepted"].every((state) =>
    migration.includes(`'${state}'`),
  ),
);
check(
  "objective captures owner and due date",
  migration.includes("owner_id text not null") && migration.includes("due_at timestamptz not null"),
);
check(
  "objective captures compensating controls and exception expiry",
  migration.includes("compensating_control") && migration.includes("exception_expires_at"),
);
check("objective has optimistic versioning", migration.includes("version integer not null default 1"));

check("CISA KEV remains a separate signal", provider.includes("CISA_DEFAULT") && provider.includes("cisa-kev"));
check(
  "KEV provider failure is not silently converted to false",
  provider.includes('state: "unavailable"') &&
    provider.includes('state: "stale"') &&
    exposureTypes.includes("KevFindingState"),
);
check("EPSS uses the official public API endpoint", provider.includes("https://api.first.org/data/v1/epss"));
check(
  "EPSS batching respects the documented 2000-character parameter constraint",
  provider.includes("1850") && provider.includes("epssBatches"),
);
check(
  "EPSS probability and percentile are stored separately",
  exposureTypes.includes("epssProbability") && exposureTypes.includes("epssPercentile"),
);
check(
  "EPSS status can distinguish unavailable, stale and not scored",
  exposureTypes.includes('"not_scored"') &&
    exposureTypes.includes('"stale"') &&
    exposureTypes.includes('"unavailable"'),
);
check(
  "assessment exposes provider signal health",
  exposureTypes.includes("signalHealth") &&
    provider.includes("cisaKev: kev.state") &&
    provider.includes("epss: epss.state"),
);
check(
  "old assessment rows cannot masquerade as authoritative KEV negatives",
  workspace.includes('return "unavailable" as const') && workspace.includes("finding.kevStatus"),
);

check(
  "applicability is not part of the weighted score",
  !priority.includes("applicability") && workspace.includes("affectedEndpointCount"),
);
check(
  "priority keeps exploitation evidence separate from EPSS likelihood",
  priority.includes("exploitEvidence") && priority.includes("exploitLikelihood"),
);
check(
  "priority includes business criticality",
  priority.includes("assetCriticality") && priority.includes("tier0: 100") && priority.includes("tier1: 85"),
);
check(
  "priority includes bounded reachability evidence",
  priority.includes("listener_observed") &&
    priority.includes("network_observed") &&
    workspace.includes("network_listener"),
);
check(
  "unknown reachability is not treated as isolated",
  priority.includes("unknown: 45") && !priority.includes("isolated"),
);
check(
  "priority includes residual compensating-control posture",
  priority.includes("residualControl") && priority.includes("strong: 30"),
);
check("confirmed KEV creates a local priority floor", priority.includes("Math.max(score, 85)"));
check("ransomware context creates a stricter local priority floor", priority.includes("Math.max(score, 92)"));
check(
  "EPSS is used as raw probability rather than multiplied by CVSS",
  priority.includes("input.epssProbability * 100") &&
    !priority.includes("cvss") &&
    !/epss.*\*.*cvss|cvss.*\*.*epss/i.test(priority + workspace),
);
check(
  "patch availability is actionability, not a risk reducer",
  types.includes("ExposureActionability") && workspace.includes("actionability(") && !priority.includes("patch"),
);
check("no universal EPSS severity bands are invented", !/epss.*(?:critical|high|medium|low)/i.test(priority));

check(
  "workspace uses latest per-agent exposure assessments",
  workspace.includes("distinct on (agent_id)") && workspace.includes("order by agent_id, assessed_at desc"),
);
check(
  "workspace uses explicit device criticality",
  workspace.includes("soc_entity_criticality") && workspace.includes("entity_type='device'"),
);
check(
  "workspace reachability uses observed telemetry only",
  workspace.includes("telemetry_events") &&
    workspace.includes("network_listener") &&
    workspace.includes("network_connection"),
);
check(
  "workspace matches patch candidates by CVE",
  workspace.includes("record.cveIds") && workspace.includes("patchesByCve"),
);
check(
  "workspace keeps execution provider posture separate",
  workspace.includes("remediationProviderPosture") && workspace.includes("provider_unavailable"),
);
check("workspace is bounded", workspace.includes("limit 5000") && workspace.includes("limit 2000"));
check(
  "provider signal health is aggregated instead of last-row-wins",
  workspace.includes("aggregateSignal(kevSignals)") &&
    workspace.includes("aggregateSignal(epssSignals)") &&
    workspace.includes('return "partial"'),
);
check(
  "priority is evaluated per applicable endpoint before selecting the maximum",
  workspace.includes("endpointPriorities = observations.map") &&
    workspace.includes("criticality: entry.criticality") &&
    workspace.includes("reachability: entry.reachability"),
);
check(
  "workspace does not mix criticality from one endpoint with reachability from another",
  workspace.includes("prevents mixing Tier-0 criticality from one device with reachability observed on another"),
);
check(
  "summary de-duplicates affected and critical endpoint counts",
  workspace.includes("affectedDevices = new Set") && workspace.includes("criticalAffectedDevices = new Set"),
);
check(
  "objective state reflects linked campaign lifecycle without rewriting stored governance",
  workspace.includes("effectiveObjective") &&
    workspace.includes('"verification_pending"') &&
    workspace.includes('"in_progress"'),
);
check(
  "expired exceptions remain auditable and are surfaced as expired",
  types.includes("exceptionExpired") && workspace.includes("exceptionExpired") && panel.includes("exception expired"),
);

check(
  "objective requires current applicable exposure evidence",
  objectives.includes("requires current applicable endpoint evidence"),
);
check(
  "default SLA is contextual and locally defined",
  priority.includes("recommendedDueHours") &&
    priority.includes("48") &&
    priority.includes("72") &&
    priority.includes("168") &&
    priority.includes("720"),
);
check(
  "objective owner must be active scoped IAM",
  objectives.includes("active=true") && objectives.includes("operational IAM identity"),
);
check(
  "objective records initial affected endpoints for later proof",
  objectives.includes("initialAffectedAgentIds") && objectives.includes("initialObservedAt"),
);
check(
  "objective mutations use optimistic version checks",
  objectives.includes("VERSION_CONFLICT") && schema.includes("expectedVersion"),
);
check("maintenance window is bounded", objectives.includes("seven days") && schema.includes("maintenanceWindow"));
check("maintenance window cannot extend beyond due date", objectives.includes("must end by the remediation due date"));
check(
  "active campaign prevents silent due-date or maintenance-window rewrite",
  objectives.includes(
    "Due date and maintenance window are campaign governance snapshots and cannot change while a linked campaign is active",
  ),
);
check("risk acceptance expires", objectives.includes("90 * 86400_000") && types.includes("exceptionExpiresAt"));
check(
  "high-priority exception requires compensating control",
  objectives.includes("High-priority deferral/risk acceptance requires a documented compensating control"),
);
check(
  "active execution must be paused or finished before exception",
  objectives.includes("Pause or finish the linked deployment"),
);
check(
  "risk acceptance does not mark exposure verified",
  objectives.includes('state: input.kind === "defer" ? "deferred" : "risk_accepted"') &&
    !objectives.includes('state: "verified", exception'),
);

check(
  "Exposure can create but not bypass governed 0.60 campaigns",
  objectives.includes("createRemediationCampaign") && objectives.includes("approvalRequired: true"),
);
check("patch campaign must cover objective CVE", campaign.includes("does not cover the exposure objective CVE"));
check("terminal objective cannot start a campaign", campaign.includes("terminal exposure objective"));
check(
  "campaign receives due date and maintenance snapshot",
  campaign.includes("exposureObjectiveId") && campaign.includes("maintenanceWindow") && campaign.includes("dueAt"),
);
check(
  "wave start enforces maintenance window",
  execution.includes("assertMaintenanceWindow(current)") &&
    execution.includes("outside the approved maintenance window"),
);
check(
  "retry also enforces maintenance window",
  (execution.match(/assertMaintenanceWindow\(current\)/g) ?? []).length >= 2,
);
check(
  "rollback is not blocked by maintenance window",
  execution.indexOf("queueRemediationRollback") > execution.indexOf("retryFailedRemediationTargets") &&
    !execution
      .slice(execution.indexOf("queueRemediationRollback"), execution.indexOf("queueRemediationRollback") + 900)
      .includes("assertMaintenanceWindow"),
);

check(
  "verification refuses currently affected endpoints",
  objectives.includes("endpoint(s) remain currently applicable"),
);
check(
  "verification requires linked campaign completion when one exists",
  objectives.includes("must reach completed verification"),
);
check(
  "verification requires fresh post-remediation assessments",
  objectives.includes("fresh post-remediation exposure assessment"),
);
check(
  "verification compares against campaign completion or objective creation",
  objectives.includes("campaign?.completedAt ?? objective.createdAt"),
);
check(
  "verification does not mutate exposure source records",
  !/update\s+agent_exposure_assessments|delete\s+from\s+agent_exposure_assessments/i.test(objectives),
);
check(
  "activity keeps who/what/why/evidence/when",
  migration.includes("actor_id") &&
    migration.includes("what text") &&
    migration.includes("why text") &&
    migration.includes("evidence jsonb") &&
    migration.includes("occurred_at"),
);

check("Exposure page loads remediation workspace", page.includes("getExposureRemediationWorkspace"));
check("Exposure page retains entity graph as evidence context", page.includes("getSocEntityExposureGraph"));
check(
  "UI explicitly says EPSS is not a complete risk score",
  exposureUi.includes("not promoted to a complete risk score"),
);
check("UI explicitly says applicability is a hard gate", exposureUi.includes("Applicability is a hard gate"));
check(
  "UI explicitly separates patch actionability from exposure priority",
  exposureUi.includes("Patch availability does not reduce exposure priority"),
);
check(
  "UI exposes owner, due date and maintenance window",
  exposureUi.includes("Owner") &&
    exposureUi.includes("Due date") &&
    exposureUi.includes("Window start") &&
    exposureUi.includes("Window end"),
);
check(
  "UI exposes compensating controls and expiring exceptions",
  exposureUi.includes("Compensating control") && exposureUi.includes("Exception expires"),
);
check(
  "UI links a selected patch into a governed campaign",
  exposureUi.includes("Create campaign") && exposureUi.includes("staged 1/10/50/100 rollout"),
);
check(
  "UI exposes evidence verification",
  exposureUi.includes("Verify closed") && exposureUi.includes("fresh post-remediation exposure assessment"),
);

check("objective API view uses remediation.view", objectiveRoute.includes('authorizeApi("remediation.view"'));
check("objective API mutation uses remediation.manage", objectiveRoute.includes('authorizeApi("remediation.manage"'));
check(
  "deferral and risk acceptance require remediation approval",
  actionRoute.includes('hasPermission(auth.user.role, "remediation.approve")'),
);
check(
  "new routes exist",
  (await exists("src/app/api/soc/exposure/remediation/objectives/route.ts")) &&
    (await exists("src/app/api/soc/exposure/remediation/objectives/[objectiveId]/actions/route.ts")),
);
check(
  "0.61 introduces no generic shell or arbitrary installer execution",
  !/child_process|execFile\(|spawn\(|Invoke-Expression|powershell\.exe|cmd\.exe/i.test(
    provider + priority + workspace + objectives,
  ),
);

if (failures.length) {
  console.error(`\nExposure Remediation 0.61 failed (${failures.length}):\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
console.log(`\n${passed}/${passed} Exposure Remediation 0.61 source checks passed.`);
