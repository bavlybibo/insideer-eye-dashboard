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
const migration = await read("database/migrations/016_incident_case_evidence_management.sql");
const lifecycle = await read("src/config/incident-case-lifecycle.ts");
const types = await read("src/types/incident-case.ts");
const schema = await read("src/schemas/incident-case.schema.ts");
const store = await read("src/services/soc/incident-case.store.ts");
const readStore = await read("src/services/soc/incident-case.read-store.ts");
const persistence = await read("src/services/soc/incident-case.persistence.ts");
const mutations = await read("src/services/soc/incident-case.mutations.ts");
const lineage = await read("src/services/soc/incident-case.lineage.ts");
const relations = await read("src/services/soc/incident-case.relations.ts");
const service = await read("src/services/soc/incident-case.service.ts");
const socIncidentService = await read("src/services/soc/incident.service.ts");
const incidentCenter = await read("src/services/incident.service.ts");
const orchestrator = await read("src/services/insider-risk/incident-orchestrator.ts");
const readRoute = await read("src/app/api/soc/incidents/[incidentId]/case/route.ts");
const actionRoute = await read("src/app/api/soc/incidents/[incidentId]/case/actions/route.ts");
const apiContracts = await read("src/config/api-contracts.ts");
const client = await read("src/services/incident-case.client.ts");
const incidentPage = await read("src/app/(platform)/incidents/[incidentId]/page.tsx");
const detail = await read("src/features/incidents/components/incident-detail-workspace.tsx");
const rails = await read("src/features/incidents/components/incident-workbench-rails.tsx");
const workspace = await read("src/features/incidents/components/incident-case-workspace.tsx");
const drawer = await read("src/features/incidents/components/incident-case-action-drawer.tsx");
const fields = await read("src/features/incidents/components/incident-case-action-fields.tsx");
const primary = await read("src/features/incidents/components/incident-case-primary-panels.tsx");
const pickers = await read("src/features/incidents/components/incident-case-reference-pickers.tsx");
const context = await read("src/features/incidents/components/incident-case-context-panels.tsx");
const generator = await read("scripts/generate-openapi.mjs");

check(
  "0.59 Incident Case contract is retained",
  [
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
  "quality chain includes 0.59 incident-case audit",
  pkg.scripts?.["verify:quality"]?.includes("incident059:audit"),
);
check("migration 016 is additive", !/drop\s+(table|column|schema)|truncate\s+/i.test(migration));
check(
  "migration explicitly preserves source evidence",
  migration.includes("never rewritten or deleted") && migration.includes("never delete source incidents or evidence"),
);

const caseTables = [
  "incident_cases",
  "incident_case_incidents",
  "incident_case_collaborators",
  "incident_case_entries",
  "incident_case_evidence_bookmarks",
  "incident_case_decisions",
  "incident_case_relations",
  "incident_case_activity",
];
for (const table of caseTables)
  check(`migration creates ${table}`, migration.includes(`create table if not exists ${table}`));
check(
  "all case tables use ENABLE RLS",
  migration.includes("ALTER TABLE %I ENABLE ROW LEVEL SECURITY") &&
    caseTables.every((table) => migration.includes(`'${table}'`)),
);
check(
  "all case tables use FORCE RLS",
  migration.includes("ALTER TABLE %I FORCE ROW LEVEL SECURITY") && migration.includes("insideer_scope_matches"),
);
check(
  "case rows preserve tenant organization environment scope",
  ["tenant_id text not null", "organization_id text not null", "environment_id text not null"].every((value) =>
    migration.includes(value),
  ),
);

for (const phase of ["detection", "incident", "investigation", "decision", "response", "recovery", "closure"]) {
  check(`lifecycle exposes ${phase}`, lifecycle.includes(`"${phase}"`) && types.includes(`"${phase}"`));
}
check(
  "storage constrains the full case lifecycle",
  ["detection", "incident", "investigation", "decision", "response", "recovery", "closure"].every((phase) =>
    migration.includes(`'${phase}'`),
  ),
);
check(
  "open cases cannot masquerade as closure",
  migration.includes("state='open' and phase <> 'closure' and closed_at is null"),
);
check(
  "closed and merged cases require closure timestamp",
  migration.includes("state in ('closed','merged') and phase='closure' and closed_at is not null"),
);
check(
  "manual phase edits are narrower than full lifecycle",
  lifecycle.includes("INCIDENT_CASE_MANUAL_TRANSITIONS") &&
    lifecycle.includes("Decision, response, recovery and closure have evidence-bound workflows"),
);
check(
  "closure is not available as a generic update field",
  !schema.match(/action:\s*z\.literal\("update-case"\)[\s\S]*?phase:[^\n]*closure/),
);
check(
  "general update cannot record closure",
  mutations.includes("Use the evidence-bound closure workflow to close a case"),
);

for (const state of [
  "none",
  "planned",
  "pending_approval",
  "in_progress",
  "contained",
  "verification_pending",
  "verified",
  "released",
  "failed",
]) {
  check(`containment state exposes ${state}`, types.includes(`"${state}"`) && migration.includes(`'${state}'`));
}
for (const reason of [
  "remediated",
  "false_positive",
  "benign_expected",
  "duplicate",
  "insufficient_evidence",
  "risk_accepted",
  "other",
]) {
  check(`closure reason exposes ${reason}`, types.includes(`"${reason}"`) && migration.includes(`'${reason}'`));
}
for (const classification of [
  "confirmed_malicious",
  "confirmed_policy_violation",
  "benign_true_positive",
  "false_positive",
  "expected_activity",
  "inconclusive",
  "duplicate",
]) {
  check(
    `classification exposes ${classification}`,
    types.includes(`"${classification}"`) && migration.includes(`'${classification}'`),
  );
}
for (const category of [
  "identity",
  "endpoint",
  "application",
  "network",
  "vulnerability",
  "policy",
  "user_action",
  "configuration",
  "unknown",
]) {
  check(
    `root-cause category exposes ${category}`,
    types.includes(`"${category}"`) && migration.includes(`'${category}'`),
  );
}

check(
  "case SLA has target deadline and source",
  ["sla_target_minutes", "sla_due_at", "sla_source"].every((value) => migration.includes(value)),
);
check(
  "default severity SLA targets are explicit",
  lifecycle.includes("critical: 60") &&
    lifecycle.includes("high: 240") &&
    lifecycle.includes("medium: 1_440") &&
    lifecycle.includes("low: 4_320"),
);
check(
  "SLA rebasing uses original openedAt",
  mutations.includes("new Date(current.openedAt).getTime() + target * 60_000") &&
    mutations.includes("product_default_rebased_from_opened_at"),
);
check(
  "case SLA reports stopped state after closure",
  persistence.includes('? "stopped"') && persistence.includes('record.state !== "open"'),
);
check(
  "case SLA exposes at-risk and breached states",
  persistence.includes('? "breached"') &&
    persistence.includes('? "at_risk"') &&
    persistence.includes("percentageConsumed >= 80"),
);
check(
  "Incident Center uses case SLA not incident age guesswork",
  incidentCenter.includes("from incident_cases") &&
    incidentCenter.includes("sla_target_minutes") &&
    incidentCenter.includes("consumed >= 0.8"),
);

check(
  "migration backfills a canonical case for retained incidents",
  migration.includes("'case_' || i.id") && migration.includes("from insider_incidents i"),
);
check(
  "migration backfills case membership",
  migration.includes("insert into incident_case_incidents") && migration.includes("'primary'"),
);
check(
  "migration only backfills lead ownership through same-scope IAM",
  migration.includes("join iam_users u") &&
    migration.includes("u.organization_id=c.organization_id") &&
    migration.includes("u.environment_id=c.environment_id"),
);
check(
  "migration backfill activity identifies system actor",
  migration.includes("system:migration-016") && migration.includes("case.backfilled"),
);

check("case creation is deterministic for an incident", store.includes("return `case_${incidentId}`"));
check(
  "case creation is idempotent",
  store.includes("returning id") && store.includes("if (!created.length) return id"),
);
check(
  "case creation does not duplicate opened activity",
  store.includes("case.opened") && store.indexOf("if (!created.length) return id") < store.indexOf("case.opened"),
);
check(
  "new incident orchestration ensures canonical case",
  orchestrator.includes("ensureIncidentCaseForIncident") &&
    orchestrator.includes("await ensureIncidentCaseForIncident(persistedIncident)"),
);
check(
  "case lookup is scope-bound",
  store.includes("organization_id=${scope.organizationId}") && store.includes("environment_id=${scope.environmentId}"),
);
check(
  "case read store scopes incident members",
  readStore.includes("organization_id=${scope.organizationId}") &&
    readStore.includes("environment_id=${scope.environmentId}"),
);
check(
  "case workspace enters exact RLS scope",
  service.includes("withRlsScope") && service.includes("loadCaseByIncidentTx"),
);
check(
  "IAM directory lookup is outside case RLS transaction",
  service.indexOf("const recordData = await withRlsScope") < service.indexOf("const directory = await listIamUsers"),
);
check(
  "owner and collaborator validation requires active incident visibility",
  service.includes("user.active") && service.includes('hasPermission(user.role, "incidents.view")'),
);

check(
  "source evidence references are validated against case membership",
  store.includes("assertEvidenceBelongsToCaseTx") && store.includes("incident_case_incidents"),
);
check(
  "response action references are validated against case membership",
  store.includes("assertResponseActionsBelongToCaseTx") && store.includes("response_actions"),
);
check(
  "invalid evidence uses controlled repository validation error",
  store.includes("new RepositoryError(") &&
    store.includes('"VALIDATION_ERROR"') &&
    store.includes("Every evidence reference must belong to an incident member of the current case"),
);
check(
  "evidence bookmarking never mutates source evidence",
  service.includes("Evidence curation changed; the source evidence record itself was not modified"),
);
check(
  "comments and analyst notes are explicitly not evidence",
  service.includes("Human-authored case context; this is not source evidence"),
);

check(
  "important decisions persist Who",
  migration.includes("actor_id text not null") && migration.includes("actor_label text not null"),
);
check("important decisions persist What", migration.includes("what text not null"));
check("important decisions persist Why", migration.includes("why text not null"));
check("important decisions persist Evidence", migration.includes("evidence_ids jsonb not null"));
check("important decisions persist When", migration.includes("occurred_at timestamptz not null"));
check(
  "decision persistence writes all five accountability dimensions",
  persistence.includes("actor_id") &&
    persistence.includes("actor_label") &&
    persistence.includes("what") &&
    persistence.includes("why") &&
    persistence.includes("evidence_ids") &&
    persistence.includes("occurred_at"),
);
check("decision persistence can bind response action receipts", persistence.includes("response_action_ids"));
check(
  "schema requires evidence for formal decisions",
  schema.includes("record-decision") && schema.includes("evidenceIds"),
);
check(
  "record-decision rejects closure bypass",
  mutations.includes("Use the evidence-bound closure workflow so classification and root cause are captured together"),
);
check(
  "investigation decision advances to decision phase",
  mutations.includes('current.phase === "investigation"') &&
    mutations.includes('phase: entersRecovery ? "recovery" : entersDecision ? "decision"'),
);
check(
  "recovery decision advances response to recovery",
  mutations.includes('current.phase === "response" && input.decisionType === "recovery"') &&
    mutations.includes("recoveryStartedAt"),
);
check(
  "recovery decision cannot be recorded outside response",
  mutations.includes("A recovery decision is only valid while the case is in response"),
);

check(
  "case state mutations use optimistic concurrency",
  service.includes("assertVersion") && service.includes("VERSION_CONFLICT") && schema.includes("expectedVersion"),
);
check(
  "case mutations lock current row before write",
  service.includes("loadCaseByIncidentTx(tx, scope, incidentId, true)"),
);
check(
  "two-case relate/merge operations acquire deterministic transaction advisory lock before row locks",
  store.includes("acquireCasePairLockTx") &&
    store.includes("order by case_id") &&
    store.includes("pg_advisory_xact_lock") &&
    service.indexOf("acquireCasePairLockTx") < service.indexOf("loadCaseByIncidentTx(tx, scope, incidentId, true)"),
);
check(
  "closed and merged cases reject further state changes",
  service.includes("assertOpen") && service.includes("cannot accept this operation"),
);
check(
  "owner reassignment updates one authoritative owner field",
  mutations.includes("nextOwnerId") && mutations.includes("ownerId: nextOwnerId"),
);
check(
  "owner reassignment normalizes previous lead collaborator",
  mutations.includes("set role='contributor'") &&
    mutations.includes("and role='lead'") &&
    mutations.includes("user_id<>${owner.id}"),
);
check(
  "owner can be explicitly unassigned",
  types.includes("ownerId?: string | null") && mutations.includes("input.ownerId === null"),
);
check(
  "owner cannot be removed as collaborator before reassign",
  mutations.includes("Reassign the case owner before removing that owner from collaborators"),
);
check(
  "collaborator API cannot create a second lead owner",
  schema.includes('role: z.enum(["contributor", "observer"])') &&
    types.includes('Exclude<IncidentCaseCollaborator["role"], "lead">'),
);
check(
  "severity changes create accountable decision records",
  mutations.includes('decisionType: "severity"') && mutations.includes("Severity changed from"),
);
check(
  "manual phase changes create accountable decision records",
  mutations.includes("Case phase changed from") &&
    mutations.includes('decisionType: input.phase === "response" ? "escalation" : "scope"'),
);

check(
  "containment requires prior decision/response context",
  mutations.includes("Containment requires an evidence-bound decision before the case enters response"),
);
check(
  "containment validates evidence",
  mutations.includes("assertEvidenceBelongsToCaseTx") && mutations.includes("set-containment"),
);
check(
  "containment validates response action ownership",
  mutations.includes("assertResponseActionsBelongToCaseTx") && mutations.includes("responseActionIds"),
);
check(
  "first containment moves decision to response",
  mutations.includes("shouldEnterResponse") && mutations.includes('current.phase === "decision"'),
);
check(
  "containment change creates formal decision",
  mutations.includes('decisionType: "containment"') && mutations.includes("case.containment.changed"),
);

check(
  "closure rejects incident/detection shortcut",
  mutations.includes("A case must enter investigation before it can be closed"),
);
check(
  "active response cannot close without recovery",
  mutations.includes("Move the case into recovery before closing an active response"),
);
check(
  "remediated closure requires recovery phase",
  mutations.includes("Remediated closure requires the case to pass through recovery first"),
);
check(
  "remediated closure requires verification timestamp",
  schema.includes("recoveryVerifiedAt") && mutations.includes("recovery verification evidence and timestamp"),
);
check(
  "closure records classification and root cause",
  mutations.includes("classification: input.classification") &&
    mutations.includes("rootCauseCategory: input.rootCauseCategory") &&
    mutations.includes("rootCauseSummary: input.rootCauseSummary"),
);
check(
  "closure reason and classification combinations are governed by one shared map",
  lifecycle.includes("INCIDENT_CLOSURE_CLASSIFICATIONS") &&
    schema.includes("allowedClosureClassifications") &&
    mutations.includes("allowedClosureClassifications(input.closureReason)"),
);
check(
  "closure creates formal closure decision",
  mutations.includes('decisionType: "closure"') && mutations.includes("case.closed"),
);

check(
  "related-case linking is evidence-bound and non-destructive",
  relations.includes("relateCaseTx") &&
    relations.includes("assertEvidenceBelongsToCaseTx") &&
    relations.includes("relation='related'") &&
    !/delete\s+from\s+insider_incidents/i.test(relations),
);
check(
  "related-case linking canonicalizes pair direction",
  relations.includes("[current.id, target.id].sort()") && relations.includes("These cases are already related"),
);
check(
  "related-case linking creates accountable scope decision",
  relations.includes('decisionType: "scope"') && relations.includes("case.related"),
);
check(
  "service exposes explicit link-related-case action",
  service.includes('input.action === "link-related-case"') && schema.includes('z.literal("link-related-case")'),
);
check(
  "merge is evidence-bound",
  lineage.includes("mergeCaseTx") &&
    lineage.includes("assertEvidenceBelongsToCaseTx") &&
    lineage.includes('decisionType: "scope"'),
);
check("merge refuses self merge", lineage.includes("A case cannot be merged into itself"));
check(
  "merge keeps highest severity",
  lineage.includes("severityRank(current.severity) > severityRank(target.severity)"),
);
check(
  "merge inherits earliest SLA deadline",
  lineage.includes("Math.min(") && lineage.includes("merge_inherited_earliest"),
);
check(
  "merge moves membership without deleting source incidents",
  lineage.includes("update incident_case_incidents") && !/delete\s+from\s+insider_incidents/i.test(lineage),
);
check(
  "merge copies collaborator curation",
  lineage.includes("insert into incident_case_collaborators") && lineage.includes("copyCaseCurationTx"),
);
check(
  "merge copies evidence bookmarks without deleting source bookmark history",
  lineage.includes("insert into incident_case_evidence_bookmarks") &&
    lineage.includes("on conflict (tenant_id, case_id, evidence_id) do nothing"),
);
check("merge retains explicit lineage relation", lineage.includes("'merged_into'") && lineage.includes("case.merged"));

check(
  "split is evidence-bound",
  lineage.includes("splitCaseTx") &&
    lineage.includes("assertEvidenceBelongsToCaseTx") &&
    lineage.includes("Split ${selected.length}"),
);
check(
  "split leaves at least one source incident",
  lineage.includes("Split must leave at least one incident member in the source case"),
);
check(
  "split rejects foreign incident members",
  lineage.includes("Split incident members must belong to the current case"),
);
check(
  "split inherits original SLA clock",
  lineage.includes("split_inherited_original_clock") && lineage.includes("openedAt") && lineage.includes("slaDueAt"),
);
check(
  "split copies collaborators",
  lineage.includes("from incident_case_collaborators") && lineage.includes("${child.id}"),
);
check(
  "split moves bookmarks only for moved incident evidence",
  lineage.includes("update incident_case_evidence_bookmarks b") &&
    lineage.includes("e.incident_id = any(${selected}::text[])"),
);
check("split preserves bidirectional lineage", lineage.includes("'split_to'") && lineage.includes("'split_from'"));
check(
  "split child activity only cites selected evidence",
  lineage.includes("childEvidenceIds") && lineage.includes("case.split.created"),
);

check(
  "case compatibility sync maps closed/merged to resolved",
  persistence.includes('record.state !== "open" || record.phase === "closure"') &&
    persistence.includes('return "resolved"'),
);
check(
  "case compatibility sync maps false positive",
  persistence.includes('record.classification === "false_positive"') &&
    persistence.includes('incident.disposition = "false_positive"'),
);
check("case compatibility sync does not rewrite source evidence", !/update\s+incident_evidence/i.test(persistence));

check("case API GET requires incidents.view", readRoute.includes('authorizeApi("incidents.view"'));
check("case mutation API requires incidents.manage", actionRoute.includes('authorizeApi("incidents.manage"'));
check("case mutation API validates dedicated schema", actionRoute.includes("incidentCaseActionSchema"));
check("case API maps repository conflicts through domain errors", actionRoute.includes("repositoryErrorResponse"));
check("client sends idempotency key", client.includes("idempotencyKey: crypto.randomUUID()"));
check(
  "API contracts expose case read route",
  apiContracts.includes("incidentCase:") && apiContracts.includes("/case`"),
);
check(
  "API contracts expose case action route",
  apiContracts.includes("incidentCaseActions:") && apiContracts.includes("/case/actions`"),
);
check(
  "OpenAPI maps IncidentCaseActionInput",
  generator.includes("IncidentCaseActionInput") && generator.includes("case\\/actions"),
);

check(
  "SOC incident workspace returns case workspace alongside timeline and graph",
  socIncidentService.includes("caseWorkspace") &&
    socIncidentService.includes("Promise.all") &&
    socIncidentService.includes("getIncidentCaseWorkspace"),
);
check(
  "incident route passes case workspace to workbench",
  incidentPage.includes("caseWorkspace") && incidentPage.includes("IncidentDetailWorkspace"),
);
check(
  "Case is a first-class workbench view",
  detail.includes('type WorkbenchView = "case"') && detail.includes('{ value: "case", label: "Case" }'),
);
check("Case opens as operating-center default", detail.includes('useState<WorkbenchView>("case")'));
check(
  "legacy Story Timeline Graph Events views are retained",
  ["Story", "Timeline", "Graph", "Events"].every((value) => detail.includes(value)),
);
check(
  "legacy 1-4 investigation hotkeys are retained",
  detail.includes('"1": "story"') &&
    detail.includes('"2": "timeline"') &&
    detail.includes('"3": "graph"') &&
    detail.includes('"4": "events"'),
);
check("Case has explicit C hotkey", detail.includes('event.key.toLowerCase() === "c"') && detail.includes("C Case"));
check("keyboard shortcuts ignore form editing", detail.includes("input, textarea, select, [contenteditable='true']"));
check(
  "context rail routes lifecycle work to Case",
  rails.includes("Open case operations") && rails.includes("evidence-bound in the Case workspace"),
);
check("context rail keeps Collect evidence", rails.includes("Collect evidence"));
check(
  "direct legacy start/containment buttons are removed from context rail",
  !detail.includes("Start investigation") && !detail.includes("Prepare containment"),
);

check(
  "Case UI shows lifecycle stepper",
  workspace.includes('aria-label="Case lifecycle"') && workspace.includes("INCIDENT_CASE_PHASES"),
);
check(
  "Case UI surfaces owner severity containment SLA and members",
  ["Owner", "Severity", "Containment", "SLA due", "Members"].every((value) => workspace.includes(value)),
);
check(
  "Case UI exposes decision containment relate merge split closure controls",
  ["Record decision", "Containment", "Relate", "Merge", "Split", "Close case"].every((value) =>
    workspace.includes(value),
  ),
);
check(
  "decision register headline is Who What Why Evidence When",
  primary.includes("Who · What · Why · Evidence · When"),
);
check(
  "evidence bookmarks are a separate curation panel",
  primary.includes("Evidence curation") && primary.includes("bookmark"),
);
check("case chronology is separate from source timeline", primary.includes("Case chronology"));
check(
  "collaborators are managed in dedicated context panel",
  context.includes("Ownership & collaborators") && context.includes("observer"),
);
check(
  "comments and analyst notes are explicitly human context",
  context.includes("analyst_note") && context.includes("never becomes source evidence"),
);
check(
  "case lineage has dedicated panel",
  context.includes("Case membership & lineage") && context.includes("peerCaseId"),
);
check(
  "action drawer sends only changed update fields",
  drawer.includes('form.ownerId !== (current.ownerId ?? \"\") ?') &&
    drawer.includes("form.severity !== current.severity ?") &&
    drawer.includes("form.phase !== current.phase ?"),
);
check("action drawer carries expected case version", drawer.includes("expectedVersion: current.version"));
check(
  "action drawer requires evidence for governed decisions",
  drawer.includes("requiresEvidence") && drawer.includes("evidenceIds.length === 0"),
);
check(
  "decision and containment UI can bind existing response-action receipts without executing them",
  fields.includes("ResponseActionPicker") &&
    drawer.includes("responseActionIds: form.responseActionIds") &&
    pickers.includes("selecting a receipt never executes or retries the action"),
);
check("UI does not offer standalone closure decision bypass", !fields.includes('"closure",'));

const caseServiceSurface = [store, readStore, persistence, mutations, lineage, relations, service].join("\n");
check(
  "case services do not execute Agent commands",
  !/createAgentCommand|network\.isolate|process\.kill|jit\.elevation|remote\.control/.test(caseServiceSurface),
);
check(
  "case services do not introduce AI verdict authority",
  !/openai|llm|ai verdict|autonomous/i.test(caseServiceSurface),
);
check(
  "case records remain operational metadata not telemetry",
  workspace.includes("Case records never replace telemetry or provider receipts"),
);

console.log(`\n${passed}/${passed + failures.length} Incident Case & Evidence Management 0.59 checks passed.`);
if (failures.length) {
  console.error("\nIncident Case audit failed:\n- " + failures.join("\n- "));
  process.exit(1);
}
