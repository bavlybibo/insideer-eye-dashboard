import { access, readFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const failures = [];
let passed = 0;
const read = (file) => readFile(path.join(root, file), "utf8");
const exists = async (file) => { try { await access(path.join(root, file)); return true; } catch { return false; } };
const check = (label, condition, detail = "") => {
  if (condition) { passed += 1; console.log(`PASS  ${label}`); }
  else { failures.push(`${label}${detail ? ` — ${detail}` : ""}`); console.log(`FAIL  ${label}${detail ? ` — ${detail}` : ""}`); }
};

const pkg = JSON.parse(await read("package.json"));
const migration = await read("database/migrations/017_endpoint_remediation_patch_management.sql");
const types = await read("src/types/remediation.ts");
const schema = await read("src/schemas/remediation.schema.ts");
const planning = await read("src/services/remediation/remediation-planning.service.ts");
const campaign = await read("src/services/remediation/remediation-campaign.service.ts");
const execution = await read("src/services/remediation/remediation-execution.service.ts");
const verification = await read("src/services/remediation/remediation-verification.ts");
const providerService = await read("src/services/remediation/remediation-provider.service.ts");
const privilege = await read("src/services/remediation/endpoint-privilege.service.ts");
const providerAuth = await read("src/services/remediation/provider-auth.ts");
const providerLease = await read("src/repositories/postgres-insider-risk/db-lease-coordinator.ts");
const shared = await read("src/services/remediation/shared.ts");
const readService = await read("src/services/remediation/remediation-read.service.ts");
const catalogRoute = await read("src/app/api/remediation/catalog/route.ts");
const campaignRoute = await read("src/app/api/remediation/campaigns/route.ts");
const actionRoute = await read("src/app/api/remediation/campaigns/[campaignId]/actions/route.ts");
const targetsRoute = await read("src/app/api/remediation/campaigns/[campaignId]/targets/route.ts");
const exceptionRoute = await read("src/app/api/remediation/campaigns/[campaignId]/exceptions/route.ts");
const providerWorkRoute = await read("src/app/api/remediation/provider/work/route.ts");
const providerReceiptRoute = await read("src/app/api/remediation/provider/receipts/route.ts");
const privilegePolicyRoute = await read("src/app/api/privilege/policies/route.ts");
const privilegeRequestRoute = await read("src/app/api/privilege/requests/route.ts");
const privilegeActionRoute = await read("src/app/api/privilege/requests/[requestId]/actions/route.ts");
const updatesPage = await read("src/app/(platform)/updates/page.tsx");
const remediationUi = await read("src/features/remediation/endpoint-remediation-workspace.tsx");
const remediationClient = await read("src/features/remediation/endpoint-remediation-client.tsx");
const privilegeUi = await read("src/features/remediation/endpoint-privilege-panel.tsx");
const policiesPage = await read("src/app/(platform)/policies/page.tsx");
const rbac = await read("src/config/rbac.ts");
const authTypes = await read("src/types/auth.ts");
const nav = await read("src/config/workspace-registry.ts");
const providerDoc = await read("docs/ENDPOINT-REMEDIATION-PROVIDER-CONTRACT-0.60.md");
const openapiGenerator = await read("scripts/generate-openapi.mjs");
const envExample = await read(".env.example");

check("0.60 package version identifies Endpoint Remediation", ["0.60.0-endpoint-remediation-patch-management", "0.61.0-exposure-remediation", "0.62.0-open-data-fabric-integrations", "0.63.0-enterprise-security-closure", "0.63.1-enterprise-ga-hardening", "0.63.2-agent-0191-dashboard-integration", "0.63.3-r1-session-freshness", "0.63.3-r2-multitenant-auth", "0.63.3-r3-support-query-refactor", "0.63.3-r4-support-realtime", "0.63.3-r5-remote-support-state-machine", "0.63.3-r6-remote-rbac-step-up", "0.63.3-r8-dashboard-architecture-cleanup", "0.63.3-r10-reproducible-builds", "0.63.3-r11-persistence-normalization", "0.63.3-r12-production-runtime-closure", "0.63.3-r13.1-shell-navigation", "0.63.3-r13.5-product-language-states"].includes(pkg.version));
check("quality chain includes 0.60 remediation audit", pkg.scripts?.["verify:quality"]?.includes("remediation060:audit"));
check("provider token hash helper is registered", pkg.scripts?.["remediation:hash-provider-token"] === "node tools/hash-remediation-provider-token.mjs");
check("migration 017 is additive", !/drop\s+(table|column|schema)|truncate\s+/i.test(migration));

const rlsTables = [
  "remediation_patch_catalog", "remediation_campaigns", "remediation_campaign_targets",
  "remediation_campaign_waves", "remediation_attempts", "remediation_exceptions",
  "endpoint_privilege_policies", "endpoint_privilege_requests", "remediation_activity",
];
for (const table of rlsTables) check(`migration creates ${table}`, migration.includes(`create table if not exists ${table}`));
check("all remediation content tables enable RLS", migration.includes("ENABLE ROW LEVEL SECURITY") && rlsTables.every((table) => migration.includes(`'${table}'`)));
check("all remediation content tables force RLS", migration.includes("FORCE ROW LEVEL SECURITY") && migration.includes("insideer_scope_matches"));
check("provider discovery queue is separate from protected content", migration.includes("create table if not exists remediation_provider_queue_index") && migration.includes("Minimal cross-scope provider work index"));
const queueBlock = migration.match(/create table if not exists remediation_provider_queue_index[\s\S]*?create index if not exists remediation_provider_queue_due_idx/)?.[0] ?? "";
check("provider queue stores no execution payload", !/record\s+jsonb|reason\s+text|target_value|package_locator|command/i.test(queueBlock));
check("provider queue has bounded lease metadata", queueBlock.includes("lease_expires_at timestamptz") && queueBlock.includes("state text"));

for (const ring of ["canary", "pilot", "broad", "production"]) check(`ring model exposes ${ring}`, types.includes(`"${ring}"`) && migration.includes(`'${ring}'`));
check("default staged rollout is 1/10/50/100", types.includes("canary: 1") && types.includes("pilot: 10") && types.includes("broad: 50") && types.includes("production: 100"));
check("planning uses stable cohort hashing", planning.includes("stableCohortScore") && shared.includes('createHash("sha256")'));
check("critical Tier 0/1 endpoints are kept out of experimental rings", planning.includes('item.criticality === "tier0" || item.criticality === "tier1"') && planning.includes('assignment.set(item.agentId, "production")'));
check("fleet planning is bounded", planning.includes("limit 10000"));
check("applicability requires exact software identity", planning.includes("software.softwareId === patch.productId"));
check("applicability requires explicit affected versions", shared.includes("patch.affectedVersions.includes(currentVersion)") && planning.includes("versionIsAffected"));
check("target version is never considered affected", shared.includes("currentVersion === patch.targetVersion"));
check("no semantic-version guessing is present", !/semver|versionRange|greaterThanVersion|lessThanVersion/i.test(planning + shared));
check("campaign planning fails closed without proven affected endpoints", planning.includes("No endpoint is proven affected") && planning.includes("Campaign planning was not advanced"));
check("planning materializes risk and criticality", planning.includes("riskScore: candidateRisk") && planning.includes("criticality: row.criticality"));
check("risk combines patch severity and exposure evidence", planning.includes("severityRisk") && planning.includes("finding.exposureScore"));

check("campaigns are always approval gated", schema.includes("approvalRequired: z.literal(true).default(true)") && campaign.includes("approvalRequired: true"));
check("approval requires verified patch source", campaign.includes("Patch source is not verified") && campaign.includes("sourceVerified"));
check("remote package approval requires SHA-256", campaign.includes("Remote package execution requires SHA-256 pinning"));
check("patch import requires SHA-256 when a package locator exists", schema.includes("A remotely fetched package must be pinned by SHA-256"));
check("patch catalog separates Windows and third-party sources", schema.includes("windows_quality") && schema.includes("windows_feature") && schema.includes("third_party"));
check("catalog distinguishes known exploited evidence", types.includes("knownExploited: boolean") && migration.includes("known_exploited boolean"));

check("provider auth stores SHA-256 digest only", providerAuth.includes("credential_sha256") && providerAuth.includes('createHash("sha256")') && !providerAuth.includes("ENDPOINT_REMEDIATION_PROVIDER_TOKEN_SHA256"));
check("provider auth uses timing-safe comparison", providerAuth.includes("timingSafeEqual"));
check("provider posture fails closed to inventory-only", providerAuth.includes('"inventory_only"') && providerAuth.includes("Execution fails closed"));
check("provider claim uses SKIP LOCKED", providerLease.includes("for update skip locked"));
check("provider work claims have five-minute leases", providerService.includes("5 * 60_000"));
check("paused campaigns defer provider work instead of dropping it", providerService.includes("deferred: true") && providerService.includes("deferRemediationProvider"));
check("terminal/non-deploying campaigns cannot hand patch work to provider", providerService.includes('campaign.state !== "deploying"'));
const claimBlock = providerService.slice(providerService.indexOf("export async function claimRemediationProviderWork"));
check("provider loads patch payload only after RLS scope", claimBlock.includes("withRlsScope(sql, scope") && claimBlock.includes("remediation_attempts") && !claimBlock.includes("select record from remediation_attempts") === false);
check("provider work requires source trust", providerService.includes("!patch.trust.sourceVerified"));

check("provider terminal receipt does not imply independent success", providerService.includes("patchProviderReceiptTruth") && providerService.includes("independent target-state verification remains pending") && !providerService.includes('providerVerified ? "succeeded"'));
check("inventory verification requires fresh exact target version", verification.includes("remediationInventoryVerificationTruth") && verification.includes("observedVersion: item?.version") && verification.includes("targetVersion: patch.targetVersion") && verification.includes("verificationBoundary:") && verification.includes("rebootRequired: targetRow.record.rebootRequired"));
check("wave progression has success and failure gates", execution.includes("minimumWaveSuccessPercent") && execution.includes("maximumWaveFailurePercent"));
check("next wave waits for previous verified completion", execution.includes("Previous non-empty wave is not verified complete") && execution.includes("Previous wave gate failed"));
check("failed endpoints obey bounded retry policy", execution.includes("target.attempt_count < current.retryPolicy.maxAttempts") && schema.includes("maxAttempts: z.number().int().min(1).max(5)"));
check("paused campaign cannot bypass pause through retry", execution.includes("Resume the campaign before retrying failed targets"));
check("rollback requires provider-asserted support", execution.includes("rollbackSupported") && execution.includes("does not claim rollback support"));
check("campaign cancellation refuses active provider work", campaign.includes("Active provider work exists") && campaign.includes("submitted",""));
check("provider receipts remain separate from verification truth", providerDoc.includes("installation is not") || providerDoc.includes("do **not** by themselves make the endpoint successful"));

check("reboot policy is explicit and bounded", schema.includes("notify_defer") && schema.includes("maintenance_only") && schema.includes("deadlineHours") && types.includes("RemediationRebootPolicy"));
check("campaign target models reboot pending", types.includes('"reboot_pending"') && migration.includes("reboot_required boolean"));
check("exceptions support deferral, exclusion, risk acceptance and incompatibility", ["defer","exclude","risk_acceptance","incompatible"].every((value) => schema.includes(`"${value}"`)));
check("deferrals must expire", schema.includes("A deferral must expire"));
check("risk acceptance requires compensating control", schema.includes("Risk acceptance requires a documented compensating control"));
check("exceptions cannot rewrite executing or verified targets", campaign.includes("already executing or verified"));

for (const permission of ["remediation.view","remediation.manage","remediation.approve","privilege.view","privilege.manage","privilege.approve"]) {
  check(`RBAC exposes ${permission}`, authTypes.includes(`"${permission}"`) && rbac.includes(`"${permission}"`));
}
const rolePermissionBlock = rbac.slice(rbac.indexOf("export const ROLE_PERMISSIONS"));
const operatorBlock = rolePermissionBlock.slice(rolePermissionBlock.indexOf("it_operator: ["), rolePermissionBlock.indexOf("employee: ["));
const socBlock = rolePermissionBlock.slice(rolePermissionBlock.indexOf("soc_analyst: ["), rolePermissionBlock.indexOf("it_operator: ["));
check("IT operator can manage but not approve remediation", operatorBlock.includes('"remediation.manage"') && !operatorBlock.includes('"remediation.approve"'));
check("SOC analyst receives remediation visibility only", socBlock.includes('"remediation.view"') && !socBlock.includes('"remediation.manage"') && !socBlock.includes('"remediation.approve"'));
check("policy-preapproved elevation requires approval permission", privilegePolicyRoute.includes("policy_approved") && privilegePolicyRoute.includes("privilege.approve"));

check("JIT policy rejects wildcard targets", schema.includes("Wildcard elevation is not allowed"));
check("file-hash JIT requires exact SHA-256", schema.includes("File-hash elevation requires an exact SHA-256"));
check("JIT duration is capped at 60 minutes", schema.includes("max(60).default(15)") && migration.includes("between 1 and 60"));
check("JIT child process inheritance is opt-in", schema.includes("allowChildProcessInheritance: z.boolean().default(false)"));
check("JIT policy distinguishes approval modes", types.includes('"support_approved"') && types.includes('"policy_approved"'));
check("approved JIT request does not claim enforcement", privilege.includes('providerState: "provider_pending"'));
check("provider cannot enforce unapproved JIT", privilege.includes("Provider cannot enforce an unapproved JIT request"));
check("expired JIT authority is never delivered", providerService.includes("expired_before_enforcement") && providerService.includes("Expired elevation authority is never delivered"));
check("JIT provider receipts distinguish active/completed/failed", schema.includes('state: z.enum(["active", "completed", "failed"])'));
check("JIT workflow does not implement local Administrators-group mutation", !/net\s+localgroup|Add-LocalGroupMember|Administrators\s+\/add|Win32_GroupUser/i.test(privilege + execution + providerService));

check("catalog API separates view and manage", catalogRoute.includes('authorizeApi("remediation.view"') && catalogRoute.includes('authorizeApi("remediation.manage"'));
check("campaign API separates view and manage", campaignRoute.includes('authorizeApi("remediation.view"') && campaignRoute.includes('authorizeApi("remediation.manage"'));
check("campaign approval and rollback require approve permission", actionRoute.includes("remediation.approve") && actionRoute.includes('"approve", "rollback"'));
check("campaign targets API is paginated and bounded", targetsRoute.includes("limit > 200") && readService.includes("Math.min(limit, 200)"));
check("exception API requires remediation management", exceptionRoute.includes('authorizeApi("remediation.manage"'));
check("provider APIs use dedicated bearer authentication", providerWorkRoute.includes("authenticateRemediationProvider") && providerReceiptRoute.includes("authenticateRemediationProvider"));
check("OpenAPI publishes the remediation provider bearer scheme", openapiGenerator.includes("remediationProviderBearer") && openapiGenerator.includes('/remediation/provider/'));
check("privilege policy API separates manage from view", privilegePolicyRoute.includes('authorizeApi("privilege.view"') && privilegePolicyRoute.includes('authorizeApi("privilege.manage"'));
check("privilege request actions require approval permission", privilegeActionRoute.includes('authorizeApi("privilege.approve"'));
check("privilege request creation requires management permission", privilegeRequestRoute.includes('authorizeApi("privilege.manage"'));

check("Updates route is now the remediation workspace", updatesPage.includes("EndpointRemediationWorkspace") && updatesPage.includes('"remediation.view"'));
check("navigation labels the endpoint remediation workspace", nav.includes('label: "Endpoint Remediation"') && nav.includes('permissions: ["remediation.view"]'));
check("remediation UI shows 1/10/50/100 rollout intent", remediationUi.includes("1% cumulative") && remediationUi.includes("10% cumulative") && remediationUi.includes("50% cumulative") && remediationUi.includes("100% cumulative"));
check("remediation UI exposes trusted catalog and campaigns", remediationClient.includes("Trusted Patch Catalog") && remediationClient.includes("Remediation Campaigns"));
check("remediation UI exposes governed wave actions", ["start_next_wave","retry_failed","rollback","verify"].every((value) => remediationClient.includes(`"${value}"`)));
check("remediation UI exposes endpoint exceptions", remediationClient.includes("Document exception") && remediationClient.includes("risk_acceptance"));
check("Policies page integrates Endpoint Privilege Management", policiesPage.includes("EndpointPrivilegePanel"));
check("JIT UI states no permanent local admin boundary", privilegeUi.includes("No permanent") || privilegeUi.includes("permanent local administrator"));
check("provider documentation forbids arbitrary shell and permanent admin", providerDoc.includes("arbitrary shell/PowerShell") && providerDoc.includes("permanent local Administrators-group membership"));
check("environment example disables provider execution unless scoped DB identity is configured", envExample.includes('ENDPOINT_REMEDIATION_PROVIDER_AUTH_MODE="disabled"') && !envExample.includes("ENDPOINT_REMEDIATION_PROVIDER_TOKEN_SHA256"));
check("provider token hash utility exists", await exists("tools/hash-remediation-provider-token.mjs"));
check("legacy UpdateRings UI is removed from primary route", !updatesPage.includes("UpdateRingsWorkspace"));

const forbidden = [planning, campaign, execution, providerService, privilege].join("\n");
check("0.60 introduces no generic remote shell", !/generic remote shell|powershell\.exe|cmd\.exe|system\.run|arbitrary shell execution/i.test(forbidden));
check("0.60 introduces no direct arbitrary installer launch", !/spawn\(|execFile\(|child_process|Start-Process|Invoke-Expression/i.test(forbidden));
check("0.60 release scripts never force npm audit fixes", !Object.values(pkg.scripts ?? {}).some((value) => String(value).includes("npm audit fix --force")));

if (failures.length) {
  console.error(`\n${failures.length} endpoint-remediation audit check(s) failed.`);
  for (const failure of failures) console.error(` - ${failure}`);
  process.exit(1);
}
console.log(`\n${passed}/${passed} Endpoint Remediation 0.60 source checks passed.`);
