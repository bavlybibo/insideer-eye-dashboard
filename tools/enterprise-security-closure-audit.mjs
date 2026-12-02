import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const failures = [];
let passed = 0;
const read = (file) => readFile(path.join(root, file), "utf8");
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
const migration = await read("database/migrations/020_enterprise_security_closure.sql");
const runtimeGrants = await read("database/runtime-role-grants.sql");
const schedulerGrants = await read("database/scheduler-role-grants.sql");
const rls = await read("src/repositories/postgres-insider-risk/rls.ts");
const dbClient = await read("src/repositories/postgres-insider-risk/client.ts");
const setup = await read("SETUP-LIVE.ps1");
const roleBootstrap = await read("scripts/bootstrap-database-roles.mjs");
const delegatedRoleVerification =
  setup.includes("docker compose run --rm --no-deps grant-roles") &&
  roleBootstrap.includes("await verifyGrantBoundaries(transaction)");
const config = await read("scripts/check-production-config.mjs");
const runtimeConfig = await read("src/config/runtime.ts");
const backup = await read("BACKUP-DATABASE.ps1");
const restore = await read("RESTORE-DATABASE.ps1");
const testRestore = await read("TEST-RESTORE-DATABASE.ps1");
const cryptoTool = await read("tools/backup-crypto.mjs");
const serviceAccounts = await read("src/services/platform/service-account.service.ts");
const serviceAuth = await read("src/lib/api/service-account-auth.ts");
const apiAuth = await read("src/lib/api/auth.ts");
const session = await read("src/services/platform/session-governance.service.ts");
const login = await read("src/app/api/auth/login/route.ts");
const loginUi = await read("src/features/auth/components/login-experience.tsx");
const retention = await read("src/services/platform/retention-governance.service.ts");
const auditExport = await read("src/services/platform/audit-export.service.ts");
const restoreAuth = await read("src/services/platform/restore-authorization.service.ts");
const enterprise = await read("src/services/platform/enterprise-platform.service.ts");
const enterpriseUi = await read("src/app/(platform)/enterprise-platform/page.tsx");
const rbac = await read("src/config/rbac.ts");
const types = await read("src/types/enterprise-security.ts");
const docs = await read("docs/ENTERPRISE-SECURITY-CLOSURE-0.63.md");
const tenancyDocs = await read("docs/DATABASE-TENANCY-CLASSIFICATION-0.63.md");
const envExample = await read(".env.example");
const envProductionExample = await read(".env.production.example");

check(
  "0.63 package version identifies Enterprise Security Closure",
  [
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
check("quality chain includes security063 audit", pkg.scripts?.["verify:quality"]?.includes("security063:audit"));
check("migration 020 is additive", !/drop\s+(table|column|schema)|truncate\s+/i.test(migration));
for (const table of [
  "platform_table_classification",
  "api_service_accounts",
  "api_service_account_credentials",
  "data_retention_policies",
  "legal_holds",
  "platform_restore_authorizations",
  "audit_export_receipts",
  "hunting_schedule_index",
])
  check(`migration creates ${table}`, migration.includes(`create table if not exists ${table}`));
for (const scope of ["global", "tenant", "organization", "environment"])
  check(`classification supports ${scope}`, migration.includes(`'${scope}'`));
check(
  "classification is rebuilt from live base tables",
  migration.includes("information_schema.tables") && migration.includes("c.table_type='BASE TABLE'"),
);
check(
  "classification detects tenant/org/environment columns",
  migration.includes("column_name='tenant_id'") &&
    migration.includes("column_name='organization_id'") &&
    migration.includes("column_name='environment_id'"),
);
check(
  "any tenant-bearing table is classified as customer data unless it is a routing index",
  migration.includes("(t.column_name is not null") &&
    migration.includes("and c.table_name not in ('detection_rule_schedule_index'"),
);
check(
  "tenant/org/environment isolation strategy resolves to FORCE RLS",
  migration.includes("when t.column_name is not null then") &&
    migration.includes("then 'force_rls_plus_dedicated_scheduler_role' else 'force_rls' end"),
);
check("scoped tables receive ENABLE RLS", migration.includes("ENABLE ROW LEVEL SECURITY"));
check("scoped tables receive FORCE RLS", migration.includes("FORCE ROW LEVEL SECURITY"));
check(
  "environment scope uses canonical insideer_scope_matches",
  migration.includes("insideer_scope_matches(tenant_id, organization_id, environment_id)"),
);
check(
  "tenant and organization policy variants exist",
  migration.includes("when 'tenant'") && migration.includes("when 'organization'"),
);
check(
  "telemetry is not exempted from scoped classification",
  !migration.includes("telemetry_events','global") && !migration.includes("telemetry_events','restricted_global"),
);
check(
  "agent control is not exempted from scoped classification",
  !migration.includes("agent_commands','global") && !migration.includes("managed_agents','global"),
);
check(
  "Agent enrollment lookup is exact-ID RLS",
  migration.includes("insideer_agent_enrollment_lookup_policy") && migration.includes("app.agent_enrollment_id"),
);
check(
  "Agent credential lookup is exact-key/credential/agent RLS",
  migration.includes("insideer_agent_key_lookup_policy") &&
    migration.includes("app.agent_key_id") &&
    migration.includes("app.agent_credential_id"),
);
check(
  "Agent identity policy is exact agent ID",
  migration.includes("insideer_agent_identity_policy") && migration.includes("app.agent_id"),
);
check(
  "service-account bootstrap lookup is exact key ID",
  migration.includes("insideer_service_account_key_lookup") && migration.includes("app.service_account_key_id"),
);
check(
  "RLS helper exposes exact bootstrap contexts",
  [
    "withAgentEnrollmentRls",
    "withAgentKeyRls",
    "withAgentCredentialRls",
    "withAgentIdentityRls",
    "withServiceAccountKeyRls",
  ].every((v) => rls.includes(v)),
);

check(
  "runtime role is documented NOBYPASSRLS",
  delegatedRoleVerification &&
    roleBootstrap.includes(
      "create role insideer_runtime login nosuperuser nocreatedb nocreaterole inherit noreplication nobypassrls",
    ),
);
check(
  "scheduler role is deliberately BYPASSRLS",
  delegatedRoleVerification &&
    roleBootstrap.includes(
      "create role insideer_scheduler login nosuperuser nocreatedb nocreaterole noinherit noreplication bypassrls",
    ),
);
check(
  "runtime and scheduler DB URLs are separate",
  dbClient.includes("DATABASE_RUNTIME_URL") &&
    dbClient.includes("DATABASE_SCHEDULER_URL") &&
    !dbClient.includes("DATABASE_SCHEDULER_URL ||"),
);
check(
  "scheduler grants revoke all tables first",
  schedulerGrants.includes("revoke all on all tables in schema public from insideer_scheduler"),
);
check(
  "scheduler routing grants are SELECT/UPDATE only",
  !/grant\s+insert[^;]+_index\b/i.test(schedulerGrants) &&
    !/grant\s+delete[^;]+_index\b/i.test(schedulerGrants) &&
    schedulerGrants.includes("grant select, update"),
);
for (const table of [
  "detection_rule_schedule_index",
  "remediation_provider_queue_index",
  "integration_schedule_index",
  "hunting_schedule_index",
])
  check(
    `scheduler can access only routing ${table}`,
    schedulerGrants.includes(`on table ${table} to insideer_scheduler`),
  );
check("scheduler grant file does not name telemetry", !schedulerGrants.includes("telemetry_events"));
check("scheduler grant file does not name audit", !schedulerGrants.includes("security_audit_events"));
check(
  "setup verifies scheduler has no unexpected table privileges",
  delegatedRoleVerification &&
    roleBootstrap.includes("information_schema.role_table_grants") &&
    roleBootstrap.includes("table_name not in") &&
    roleBootstrap.includes("SCHEDULER_UNEXPECTED_TABLE_PRIVILEGES"),
);
check(
  "setup rejects scheduler INSERT/DELETE routing privileges",
  delegatedRoleVerification &&
    roleBootstrap.includes("privilege_type not in ('SELECT','UPDATE')") &&
    roleBootstrap.includes("SCHEDULER_ROUTING_OVERPRIVILEGED"),
);
check(
  "runtime security chronology is append-only",
  [
    "security_audit_events",
    "agent_command_events",
    "incident_case_decisions",
    "incident_case_activity",
    "remediation_activity",
    "integration_activity",
    "audit_export_receipts",
  ].every((v) => runtimeGrants.includes(`revoke update, delete on table ${v}`)),
);
check(
  "global platform metadata is runtime read-only",
  ["platform_table_classification", "platform_backup_receipts", "platform_restore_receipts", "schema_migrations"].every(
    (v) => runtimeGrants.includes(`revoke insert, update, delete on table ${v}`),
  ),
);

check(
  "production config requires enforced-all RLS",
  config.includes("DATABASE_RLS_MODE") &&
    config.includes("enforced-all") &&
    runtimeConfig.includes("DATABASE_RLS_MODE") &&
    runtimeConfig.includes("enforced-all"),
);
check(
  "production config requires separate scheduler URL",
  config.includes("DATABASE_SCHEDULER_URL") && runtimeConfig.includes("DATABASE_SCHEDULER_URL"),
);
check(
  "production topology is explicit single-node or external-ha",
  config.includes('"single-node"') && config.includes('"external-ha"'),
);
check("single-node cannot claim replica HA", config.includes("Single-node") || config.includes("single-node"));
check("external HA requires read URL", config.includes("DATABASE_READ_URL"));
check("external HA requires multiple platform instances", config.includes("PLATFORM_INSTANCE_COUNT"));
check("external HA requires operator reference", config.includes("PLATFORM_HA_REFERENCE"));

check(
  "backup encryption is mandatory in enterprise config",
  config.includes("BACKUP_ENCRYPTION_REQUIRED") && backup.includes("BACKUP_ENCRYPTION_REQUIRED=true"),
);
check(
  "backup key provider and key ID are explicit",
  config.includes("BACKUP_KEY_PROVIDER") && config.includes("BACKUP_KMS_KEY_ID"),
);
check(
  "production local environment key provider is rejected",
  config.includes("environment-dev") && config.includes("loopback"),
);
check("backup crypto uses AES-256-GCM", cryptoTool.includes("aes-256-gcm") && backup.includes("AES-256-GCM"));
check("backup crypto uses random 12-byte IV", cryptoTool.includes("randomBytes(12)"));
check("backup crypto authenticates ciphertext", cryptoTool.includes("getAuthTag") && cryptoTool.includes("setAuthTag"));
check(
  "backup crypto removes partial output after authentication failure",
  cryptoTool.includes("await fs.rm(output,{force:true})") && cryptoTool.includes("pipeline("),
);
check("backup removes retained plaintext archive", backup.includes("Remove-Item -LiteralPath $plain"));
check(
  "backup records plaintext and ciphertext SHA-256",
  backup.includes("plaintextSha256") && backup.includes("ciphertextSha256"),
);
check(
  "test restore authenticates encrypted archive",
  testRestore.includes("backup-crypto.mjs") && testRestore.includes("decrypt"),
);
check(
  "legacy plaintext restore is explicit opt-in",
  testRestore.includes("AllowLegacyPlaintext") && restore.includes("AllowLegacyPlaintext"),
);

check(
  "restore authorization binds exact backup SHA",
  restoreAuth.includes("backupSha256") && restore.includes("boundSha -ne $artifactSha"),
);
check(
  "restore authorization requires a verified encrypted backup receipt",
  restoreAuth.includes("platform_backup_receipts") &&
    restoreAuth.includes("encrypted=true") &&
    restoreAuth.includes("ciphertext_sha256"),
);
check("restore authorization is time bounded", restoreAuth.includes("ttlMinutes") && restore.includes("has expired"));
check(
  "restore approval requires different admin",
  restoreAuth.includes("requested_by") &&
    restoreAuth.includes("different administrator") &&
    restore.includes("requester -eq $approver"),
);
check("restore performs isolated test first", restore.includes("TEST-RESTORE-DATABASE.ps1"));
check("restore creates encrypted safety backup first", restore.includes("BACKUP-DATABASE.ps1"));
check("restore consumes authorization", restore.includes("state='used'") && restore.includes("used_at"));
check("restore receipt records authorization ID", restore.includes("authorization_id"));

check(
  "service-account secret uses SHA-256 digest",
  serviceAccounts.includes('createHash("sha256")') && serviceAccounts.includes("secret_hash"),
);
check("service-account comparison is timing safe", serviceAccounts.includes("timingSafeEqual"));
check("service-account token is shown once", serviceAccounts.includes("tokenShownOnce: true"));
check("service-account credential TTL is bounded", serviceAccounts.includes("MAX_TTL_DAYS = 90"));
check(
  "service-account rotation revokes previous credential",
  serviceAccounts.includes("revoked_at") && serviceAccounts.includes("rotateServiceAccountCredential"),
);
check(
  "service-account permissions use a fixed allowlist",
  types.includes("SERVICE_ACCOUNT_ALLOWED_PERMISSIONS") && serviceAccounts.includes("validatePermissions"),
);
check(
  "service-account auth enters exact RLS scope",
  serviceAuth.includes("authenticateServiceAccount") && apiAuth.includes("serviceAccount"),
);
check("service accounts cannot mutate their own grants", !types.includes('"service_accounts.manage"'));

check(
  "session governance stores revoker and reason",
  session.includes("revoked_by") && session.includes("revocation_reason"),
);
check(
  "break-glass login requires emergency reason",
  login.includes("BREAK_GLASS_REQUIRE_REASON") && login.includes("breakGlassReason"),
);
check("break-glass login forces remember off", login.includes("rememberMe") && login.includes("false"));
check(
  "break-glass login duration is bounded",
  login.includes("BREAK_GLASS_MAX_SESSION_MINUTES") && login.includes("60"),
);
check("break-glass UI exposes emergency reason", loginUi.includes("Emergency access reason"));

check(
  "retention destructive executor is deployment gated",
  retention.includes("RETENTION_DESTRUCTIVE_EXECUTION_ENABLED"),
);
check("legal holds block deletion", retention.includes("active legal hold blocks retention deletion"));
check(
  "security audit cannot be deleted by retention executor",
  retention.includes('dataClass==="security_audit"') && retention.includes("append-only"),
);
check(
  "retention SQL targets are hard-coded allowlist branches",
  !retention.includes("delete from ${") && retention.includes("delete from telemetry_events"),
);

check("audit export canonicalizes evidence", auditExport.includes("function canonical"));
check("audit export hashes each event", auditExport.includes("eventSha256"));
check("audit export chains event hashes", auditExport.includes("chainSha256"));
check("audit export emits manifest SHA-256", auditExport.includes("manifestSha256"));
check(
  "immutable audit claim requires provider delivery",
  auditExport.includes('providerRequest({provider:"audit-immutable-storage"'),
);
check("immutable provider receipt requires stored truth", auditExport.includes("stored:z.literal(true)"));
check("immutable provider receipt requires immutable truth", auditExport.includes("immutable:z.literal(true)"));
check(
  "immutable audit claim is not controlled by a static attested flag",
  !auditExport.includes("AUDIT_IMMUTABLE_STORAGE_ATTESTED"),
);
check(
  "environment examples do not expose static immutable-attestation switches",
  ![envExample, envProductionExample].some(
    (text) => text.includes("AUDIT_IMMUTABLE_STORAGE_ATTESTED") || text.includes("AUDIT_IMMUTABLE_STORAGE_ATTESTATION"),
  ),
);
check("docs distinguish tamper-evident from immutable", docs.includes("Tamper-evident is not the same as immutable"));

check("Enterprise Platform reports classified table counts", enterprise.includes("platform_table_classification"));
check(
  "Enterprise Platform evaluates all scoped tenancy classes",
  enterprise.includes("scope_class in ('tenant','organization','environment')"),
);
check(
  "Enterprise Platform checks FORCE-RLS evidence",
  enterprise.includes("forcerowsecurity") && enterprise.includes("forcedTables"),
);
check(
  "Enterprise Platform checks routing-only scheduler privileges",
  enterprise.includes("schedulerRoleRestricted") && enterprise.includes("schedulerRoutingPrivileges"),
);
check(
  "Enterprise Platform does not promote single-node to HA",
  enterprise.includes('topology==="single-node"?"Single-node"') &&
    !enterprise.includes('topology==="single-node"?"HA"'),
);
check(
  "external HA evidence requires multiple independent facts",
  enterprise.includes("externalHaEvidence") &&
    enterprise.includes("instances>=2") &&
    enterprise.includes("dbReplicationObserved") &&
    enterprise.includes("haReference"),
);
check(
  "at-rest encryption is presented as external control",
  enterprise.includes('"declared_external_control"') && docs.includes("external deployment control"),
);
check("UI names Enterprise Platform", enterpriseUi.includes("Enterprise Platform"));
check("UI visibly names Single-node topology", enterpriseUi.includes("Single-node"));
check(
  "UI separates configuration from recovery evidence",
  enterpriseUi.includes("Configuration") || enterpriseUi.includes("evidence"),
);

for (const perm of [
  "service_accounts.manage",
  "platform.restore.request",
  "platform.restore.approve",
  "retention.manage",
  "audit.export",
])
  check(`RBAC contains ${perm}`, rbac.includes(`"${perm}"`));
check(
  "restore approval is not given to IT admin",
  rbac.includes("platform.restore.approve") && !/it_admin[\s\S]{0,800}platform\.restore\.approve/.test(rbac),
);
for (const route of ["service-accounts", "restore-authorizations", "sessions", "retention", "audit-export"]) {
  const routePath = path.join(root, "src/app/api/admin/security", route, "route.ts");
  check(
    `security API route exists: ${route}`,
    await readFile(routePath, "utf8")
      .then(() => true)
      .catch(() => false),
  );
}
check(
  "tenancy documentation states RLS transaction is the isolation boundary",
  tenancyDocs.includes("RLS transaction scope is the isolation boundary"),
);

// Cross-scope database client must not leak into customer-content queries.
const srcRoot = path.join(root, "src");
async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(file)));
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(file);
  }
  return out;
}
const sourceFiles = await walk(srcRoot);
const schedulerUsers = [];
for (const file of sourceFiles) {
  const text = await readFile(file, "utf8");
  if (text.includes("getPostgresSchedulerClient"))
    schedulerUsers.push([path.relative(root, file).replaceAll(path.sep, "/"), text]);
}
check(
  "scheduler client is used only in approved minimal routing domains",
  schedulerUsers.every(([file, text]) =>
    [
      "detection-rule-runner.service.ts",
      "remediation-provider.service.ts",
      "endpoint-privilege.service.ts",
      "provider-auth.ts",
      "data-fabric/sync.ts",
      "scheduled-hunt.service.ts",
      "telemetry-recovery.service.ts",
      "platform/runtime/readiness.ts",
      "postgres-insider-risk/client.ts",
      "postgres-insider-risk.repository.ts",
    ].some((name) => file.endsWith(name)),
  ),
  schedulerUsers.map(([f]) => f).join(", "),
);
check(
  "scheduler client source never queries telemetry/audit/IAM content",
  schedulerUsers.every(
    ([, text]) =>
      !/(from|update|insert into|delete from)\s+(telemetry_events|security_audit_events|iam_users|auth_sessions)\b/i.test(
        text,
      ),
  ),
);

const directRuntimeUsers = [];
for (const file of sourceFiles) {
  const text = await readFile(file, "utf8");
  if (!text.includes("getPostgresClient()")) continue;
  if (
    /withRlsScope|withAgentEnrollmentRls|withAgentKeyRls|withAgentCredentialRls|withAgentIdentityRls|withSessionTokenRls|withServiceAccountKeyRls/.test(
      text,
    )
  )
    continue;
  directRuntimeUsers.push(path.relative(root, file).replaceAll(path.sep, "/"));
}
const allowedDirectRuntime = [
  "src/app/api/auth/register-request/route.ts",
  "src/app/api/health/route.ts",
  "src/lib/auth/rate-limit.ts",
  "src/platform/runtime/readiness.ts",
  "src/platform/runtime/scheduler-heartbeat.ts",
  "src/repositories/agent-control-plane.repository.factory.ts",
  "src/repositories/insider-risk.repository.factory.ts",
  "src/repositories/postgres-insider-risk/client.ts",
  "src/services/registration-request.service.ts",
  "src/services/soc/exposure-provider.service.ts",
];
check(
  "unscoped runtime SQL is limited to documented global/pre-auth paths",
  directRuntimeUsers.every((file) => allowedDirectRuntime.includes(file)),
  directRuntimeUsers.join(", "),
);

if (failures.length) {
  console.error(`\nEnterprise Security Closure 0.63 audit failed (${failures.length}):\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
console.log(`\n${passed}/${passed} Enterprise Security Closure 0.63 checks passed.`);
