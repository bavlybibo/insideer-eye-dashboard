import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { ROLE_PERMISSIONS } from "../src/config/rbac.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const failures = [];

function read(path) {
  return readFileSync(join(root, path), "utf8");
}

function json(path) {
  return JSON.parse(read(path));
}

function check(condition, message) {
  if (!condition) failures.push(message);
}

function hash(value) {
  return createHash("sha256").update(value).digest("hex");
}

function exactSet(actual, expected, label) {
  const actualSet = new Set(actual);
  const expectedSet = new Set(expected);
  const missing = [...expectedSet].filter((item) => !actualSet.has(item));
  const extra = [...actualSet].filter((item) => !expectedSet.has(item));
  check(missing.length === 0, `${label}: missing ${missing.join(", ")}`);
  check(extra.length === 0, `${label}: unexpected ${extra.join(", ")}`);
}

function filesBelow(directory, name) {
  const result = [];
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) result.push(...filesBelow(path, name));
    else if (entry === name) result.push(path);
  }
  return result;
}

const baseline = json("contracts/iam-b-implementation-baseline-v1.json");
const permissionCatalog = json("contracts/iam-permission-catalog-v1.json");
const roleCatalog = json("contracts/iam-role-catalog-v1.json");
const pageRegistry = json("contracts/iam-b-protected-pages-v1.json");
const qualification = json("contracts/iam-b-qualification-evidence-v1.json");
const packageManifest = json("package.json");

check(permissionCatalog.catalog_version === "1.1.0", "permission catalog must use approved additive version 1.1.0");
check(permissionCatalog.permissions.length === 98, "permission catalog must contain 96 baseline + 2 Network permissions");
const originalCatalogBytes = read("contracts/iam-permission-catalog-v1.json").replaceAll("\r\n", "\n")
  .replace('"catalog_version": "1.1.0"', '"catalog_version": "1.0.0"')
  .split("\n").filter((line) => !/"id": "network\.(?:observations\.ingest|sensor\.heartbeat)"/u.test(line)).join("\n");
check(
  hash(originalCatalogBytes) === baseline.permission_catalog.sha256,
  "original 96-permission catalog bytes differ from the preserved IAM-B baseline after removing only the approved Network delta",
);
const permissionIds = permissionCatalog.permissions.map((permission) => permission.id);
check(new Set(permissionIds).size === 98, "permission catalog contains a duplicate ID");
check(!permissionIds.some((permission) => permission.includes("*")), "wildcard permission is prohibited");

for (const [role, expected] of Object.entries(baseline.legacy_roles)) {
  const permissions = ROLE_PERMISSIONS[role];
  check(Boolean(permissions), `legacy role ${role} is missing`);
  if (!permissions) continue;
  check(permissions.length === expected.permission_count, `${role}: legacy permission count changed`);
  check(hash(JSON.stringify([...permissions].sort())) === expected.sha256, `${role}: legacy permission hash changed`);
}

const roleKeys = roleCatalog.roles.map((role) => role.key);
check(new Set(roleKeys).size === roleKeys.length, "role catalog contains a duplicate key");
for (const role of roleCatalog.roles) {
  const permissions = role.permissions_from_legacy ? ROLE_PERMISSIONS[role.legacy_role] : (role.permissions ?? []);
  check(Boolean(permissions), `${role.key}: missing legacy permission source`);
  check(new Set(permissions ?? []).size === (permissions ?? []).length, `${role.key}: duplicate permission`);
  check(
    (permissions ?? []).every((permission) => permissionIds.includes(permission)),
    `${role.key}: unknown permission`,
  );
  check(!(permissions ?? []).some((permission) => permission.includes("*")), `${role.key}: wildcard permission`);
}
for (const legacyRole of ["it_operator", "soc_analyst", "it_admin", "super_admin"]) {
  const compatibility = roleCatalog.roles.find((role) => role.key === `${legacyRole}_legacy`);
  check(compatibility?.assignable === false, `${legacyRole}_legacy must be migration-only`);
  check(compatibility?.permissions_from_legacy === true, `${legacyRole}_legacy must derive exact legacy permissions`);
}

const platformRoot = join(root, "src", "app", "(platform)");
const discoveredPages = filesBelow(platformRoot, "page.tsx")
  .map((path) => relative(root, path).split(sep).join("/"))
  .filter((path) => !path.includes("/[...slug]/"))
  .sort();
const registeredPages = pageRegistry.pages.map((page) => page.source).sort();
check(
  pageRegistry.pages.length === 40,
  `protected page registry must contain 40 pages, found ${pageRegistry.pages.length}`,
);
exactSet(registeredPages, discoveredPages, "protected page source registry");
for (const page of pageRegistry.pages) {
  check(permissionIds.includes(page.permission), `${page.route}: unknown permission ${page.permission}`);
  const source = read(page.source);
  check(
    source.includes(`requirePagePermission("${page.permission}")`),
    `${page.route}: missing exact server-side permission check`,
  );
  check(source.includes("await requirePagePermission"), `${page.route}: permission check must complete before render`);
}

const apiRoot = join(root, "src", "app", "api");
const protectedApiFiles = filesBelow(apiRoot, "route.ts")
  .filter((path) => readFileSync(path, "utf8").includes("authorizeApi("))
  .sort();
let protectedApiHandlers = 0;
for (const path of protectedApiFiles) {
  const source = readFileSync(path, "utf8");
  const methods = [...source.matchAll(/export\s+async\s+function\s+(GET|POST|PUT|PATCH|DELETE)\s*\(/gu)];
  for (let index = 0; index < methods.length; index += 1) {
    protectedApiHandlers += 1;
    const start = methods[index].index;
    const end = methods[index + 1]?.index ?? source.length;
    const body = source.slice(start, end);
    const canonicalBoundary = /await\s+authorizeApi\s*\(/u.test(body);
    const collectorBoundary = body.includes("authenticateCollector(") && body.includes("ensureCollectorScope(");
    const label = `${relative(root, path).split(sep).join("/") }::${methods[index][1]}`;
    check(canonicalBoundary || collectorBoundary, `${label}: protected API boundary missing`);
    if (canonicalBoundary) {
      const authorizationIndex = body.search(/await\s+authorizeApi\s*\(/u);
      const denialGuardIndex = body.slice(authorizationIndex).search(/if\s*\(\s*!\s*\w+\.ok\s*\)/u);
      check(denialGuardIndex >= 0, `${label}: authorization denial must stop protected access`);
    }
  }
}
// A2D3 adds one protected Agent-metadata route with GET and PATCH handlers.
check(protectedApiFiles.length === 144, `protected API file count changed: ${protectedApiFiles.length}`);
check(protectedApiHandlers === 184, `protected API handler count changed: ${protectedApiHandlers}`);

const migration = read("database/migrations/042_iam_b_shadow_authorization.sql");
const receiptMigration = read("database/migrations/044_iam_b1_decision_authentication_context.sql");
for (const table of [
  "iam_principals",
  "iam_identity_providers",
  "iam_identities",
  "iam_memberships",
  "iam_membership_scopes",
  "iam_roles",
  "iam_permissions",
  "iam_role_permissions",
  "iam_role_assignments",
  "iam_authorization_decisions",
]) {
  check(migration.includes(table), `migration: missing ${table}`);
}
for (const marker of [
  "kind in ('USER','SERVICE','BREAK_GLASS','SYSTEM')",
  "state in ('ACTIVE','SUSPENDED','REVOKED')",
  "assignment_type='ACTIVE'",
  "id text not null check (id ~ '^[a-z][a-z0-9_.]*$' and id not like '%*%')",
  "ALTER TABLE %I FORCE ROW LEVEL SECURITY",
  "alter table iam_authorization_decisions force row level security",
  "revoke update, delete on table iam_authorization_decisions from insideer_runtime",
  "iam_b_membership_scope_invalidate_trg",
  "iam_b_assignment_invalidate_trg",
  "iam_b_group_membership_invalidate_trg",
  "iam_b_role_permission_invalidate_trg",
  "iam_b_principal_state_invalidate_trg",
  "iam_b_legacy_user_state_sync_trg",
  "foreign key (tenant_id, service_account_id) references api_service_accounts(tenant_id, id) on delete restrict",
  "iam_b_identity_kind_guard_trg",
  "iam_b_group_member_guard_trg",
  "iam_b_identity_authority_invalidate_trg",
  "iam_b_service_account_state_sync_trg",
  "Externally-owned group identity is immutable",
]) {
  check(migration.includes(marker), `migration: missing invariant ${marker}`);
}
check(!migration.includes("drop column role"), "migration must preserve iam_users.role");
check(!/assignment_type[^\n]*ELIGIBLE/u.test(migration), "IAM-B must not implement ELIGIBLE assignments");
for (const marker of [
  "authentication_context_summary",
  "interactive",
  "method",
  "mfa",
  "stepUpPurpose",
  "iam_authorization_decisions_auth_context_check",
]) {
  check(receiptMigration.includes(marker), `receipt migration: missing bounded context marker ${marker}`);
}
check(
  receiptMigration.includes(
    "authentication_context_summary - array['interactive','method','mfa','stepUpPurpose']::text[] = '{}'::jsonb",
  ),
  "receipt migration must reject every authentication context key outside the reviewed allowlist",
);

const authorizationService = read("src/services/iam/authorization.service.ts");
const authorizationCore = read("src/services/iam/authorization-core.ts");
const authorizationRepository = read("src/repositories/iam-authorization.repository.ts");
const apiAuthorization = read("src/lib/api/auth.ts");
const pageAuthorization = read("src/lib/auth/page-authorization.ts");
check(authorizationService.includes('configured === "shadow"'), "SHADOW authorization mode is missing");
check(authorizationService.includes('configured === "target"'), "TARGET compatibility mode is missing");
check(authorizationService.includes('return "LEGACY"'), "unknown authorization modes must safely fall back to LEGACY");
check(
  apiAuthorization.includes("legacyAllowed") &&
    apiAuthorization.includes("compareAuthorization") &&
    apiAuthorization.includes("enforcementAllows"),
  "API comparison/enforcement boundary missing",
);
check(
  pageAuthorization.includes("legacyAllowed") &&
    pageAuthorization.includes("compareAuthorization") &&
    pageAuthorization.includes("enforcementAllows"),
  "page comparison/enforcement boundary missing",
);
check(authorizationCore.includes('mode !== "TARGET"'), "non-target modes must preserve legacy authority");
check(
  authorizationCore.includes('legacyAllowed && targetEffect === "ALLOW"'),
  "TARGET compatibility enforcement must retain the legacy-denial veto",
);
check(authorizationCore.includes("RESOURCE_SCOPE_MISMATCH"), "resource scope mismatch denial missing");
check(authorizationCore.includes("AUTHORIZED_POLICY_REQUIRED"), "domain-policy handoff marker missing");
check(authorizationCore.includes("request.context?.interactive"), "interactive service-principal denial missing");
check(
  authorizationRepository.includes("authority_revision: Number(membershipRow.authority_revision)"),
  "PostgreSQL bigint authority revisions must be normalized before strict session comparison",
);

const groupDirectory = read("src/services/iam/group-directory.service.ts");
const scim = read("src/services/iam/scim.service.ts");
const scimCore = read("src/services/iam/scim-core.ts");
check(groupDirectory.includes("externalId is immutable"), "SCIM external group IDs must be immutable");
check(groupDirectory.includes("state='TOMBSTONED'"), "group deletion must preserve history by tombstoning");
check(groupDirectory.includes("ownership='EXTERNAL'"), "SCIM groups must be externally owned");
check(scim.includes("scimUserMemberValues"), "SCIM group parsing must use the reviewed pure boundary");
check(scimCore.includes("Nested SCIM groups are not an authorization source"), "nested SCIM group denial missing");

const sessionSource = read("src/lib/auth/session.ts");
check(sessionSource.includes("targetAuthorityRevision"), "session target authority revision binding missing");
check(sessionSource.includes('iamAuthorizationMode() !== "LEGACY"'), "non-legacy sessions must bind target authority");

const oidcSource = read("src/lib/auth/oidc.ts");
const oidcVerifier = read("src/lib/auth/oidc-token-verifier.ts");
const oidcVerifierCore = read("src/lib/auth/oidc-token-verifier-core.ts");
check(packageManifest.dependencies?.jose === "6.2.12", "jose must remain exact-pinned at 6.2.12");
check(oidcVerifier.includes("verifyOidcIdToken"), "runtime OIDC adapter must use the reviewed verifier core");
check(oidcVerifierCore.includes("createRemoteJWKSet"), "OIDC verifier must use jose remote JWKS handling");
check(oidcVerifierCore.includes("jwtVerify"), "OIDC verifier must use jose JWT verification");
check(oidcSource.includes("findIamUserByTargetOidc"), "OIDC login must bind the target identity authority");
check(!oidcSource.includes("findIamUserByEmail"), "OIDC email fallback authority is prohibited");
check(!oidcSource.includes("roleFromOidcClaims"), "OIDC role-claim authority is prohibited");
check(
  oidcSource.includes("same provider, issuer, and subject"),
  "OIDC step-up must preserve exact provider/issuer/subject identity",
);

const agentArtifacts = ["Cargo.toml", "src/main.rs", "architecture/repository-map.json"].filter((path) => {
  try {
    return statSync(join(root, path)).isFile();
  } catch {
    return false;
  }
});
check(agentArtifacts.length === 0, "Agent/H13 artifacts unexpectedly entered the dashboard implementation boundary");

for (const document of [
  "docs/architecture/IAM_B_IMPLEMENTATION.md",
  "docs/architecture/IAM_B_MIGRATION_EVIDENCE.md",
  "docs/architecture/IAM_B_QUALIFICATION.md",
]) {
  check(read(document).length > 500, `${document}: qualification record is missing or incomplete`);
}
const implementationRecord = read("docs/architecture/IAM_B_IMPLEMENTATION.md");
const migrationRecord = read("docs/architecture/IAM_B_MIGRATION_EVIDENCE.md");
const qualificationRecord = read("docs/architecture/IAM_B_QUALIFICATION.md");
check(qualification.state === "PASS", "qualification state must be PASS after all IAM-B.1 gates close");
check(
  qualification.implementation_state === "TARGET_ENFORCEMENT_READY",
  "implementation must record target-enforcement readiness",
);
check(qualification.runtime.default_authority === "LEGACY", "legacy authority must remain the default");
check(qualification.runtime.target_mode_available === true, "target compatibility mode must be available");
check(qualification.runtime.target_enabled_by_default === false, "target mode must remain disabled by default");
check(
  qualification.runtime.compatibility_veto === "TARGET_ALLOW_AND_LEGACY_DENY_IS_DENY",
  "target mode must retain the legacy-denial compatibility veto",
);
check(qualification.ready_for_iam_c === true, "closed IAM-B.1 evidence must record IAM-C readiness");
check(
  qualification.closed_conditions.some(
    (condition) => condition.id === "OIDC_MATURE_LIBRARY_FAIL" && condition.status === "PASS",
  ),
  "OIDC mature-library blocker closure must remain explicit",
);
check(qualification.blocking_conditions.length === 0, "closed IAM-B.1 evidence must not retain blockers");
check(qualification.parity.allow_expansions === 0, "qualification records an authorization expansion");
check(qualification.parity.deny_regressions === 0, "qualification records an authorization regression");
check(
  qualification.parity.unexplained_differences === 0,
  "qualification records an unexplained authorization difference",
);
check(qualification.database.isolated === true, "qualification database must be isolated");
check(qualification.database.development_database_modified === false, "development database must remain unmodified");
check(qualification.database.migrations.last === 44, "qualification evidence must include migration 044");
check(qualification.database.migrations.status === "PASS", "migration qualification must pass");
check(qualification.database.migrations.clean_install?.status === "PASS", "migration 044 clean-install evidence missing");
check(qualification.database.migrations.upgrade?.status === "PASS", "migration 044 upgrade evidence missing");
check(
  qualification.database.migrations.upgrade?.existing_receipt_readable === true,
  "migration 044 upgrade must preserve existing receipt readability",
);
check(qualification.parity.legacy_role_comparisons === 1440, "legacy role parity count changed");
check(qualification.parity.qualification_principal_comparisons === 2304, "qualification parity count changed");
check(
  qualification.parity.development_active_principal_comparisons === 288,
  "active-development parity count changed",
);
check(qualification.closure?.authorization_mode_default === "legacy", "machine evidence default mode changed");
check(qualification.closure?.target_mode_enabled === false, "machine evidence must not claim target enabled");
check(qualification.closure?.route_coverage?.protected_server_entry_points === 215, "route evidence count changed");
check(qualification.closure?.route_coverage?.gaps === 0, "route evidence contains unresolved gaps");
for (const control of [
  "row_level_security",
  "decision_receipts",
  "session_authority_invalidation",
  "bounded_authority_races",
  "oidc_authority_isolation",
  "oidc_mature_verifier",
  "oidc_adversarial_matrix",
  "scim_boundary",
  "target_compatibility_veto",
  "agent_h13_boundary",
]) {
  check(qualification.controls[control] === "PASS", `qualification control ${control} must pass`);
}
check(implementationRecord.includes("TARGET_ENFORCEMENT_READY"), "implementation record must report target readiness");
check(migrationRecord.includes("044"), "migration record must include migration 044 qualification");
check(qualificationRecord.includes("**PASS**"), "qualification record must report PASS");
check(qualificationRecord.includes("Ready for IAM-C: `YES`"), "qualification record must record IAM-C readiness");

if (failures.length) {
  console.error("IAM-B implementation audit: FAIL");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log(`IAM-B catalog and role baseline: PASS (${permissionIds.length} permissions, ${roleKeys.length} roles)`);
console.log(`IAM-B protected page closure: PASS (${pageRegistry.pages.length}/${discoveredPages.length})`);
console.log(`IAM-B protected API closure: PASS (${protectedApiHandlers} handlers across ${protectedApiFiles.length} files)`);
console.log("IAM-B migration/RLS/session invariants: PASS");
console.log("IAM-B OIDC/SCIM authority isolation: PASS");
console.log("IAM-B Agent/H13 boundary: PASS");
console.log("IAM-B qualification record: PASS (OIDC blocker closed)");
console.log("IAM-B implementation audit: PASS (TARGET compatibility ready, LEGACY remains default)");
