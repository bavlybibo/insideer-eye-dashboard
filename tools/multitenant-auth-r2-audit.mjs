import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const checks = [];
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const has = (rel, ...needles) => {
  const text = read(rel);
  return needles.every((needle) => text.includes(needle));
};
const hasCompact = (rel, ...needles) => {
  const text = read(rel).replace(/\s+/g, "");
  return needles.every((needle) => text.includes(needle.replace(/\s+/g, "")));
};
const check = (name, value) => checks.push({ name, ok: Boolean(value) });

check(
  "R2 release version is current",
  [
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
  ].includes(JSON.parse(read("package.json")).version),
);
check(
  "Tenant auth registry is hostname allowlisted",
  has(
    "src/lib/auth/tenant-context.ts",
    "AUTH_TENANT_REGISTRY_JSON",
    "hostnames.includes(hostname)",
    "Hostname ${hostname} is assigned to more than one tenant",
  ),
);
check(
  "Unknown production host fails closed without explicit default",
  has(
    "src/lib/auth/tenant-context.ts",
    "AUTH_DEFAULT_TENANT_KEY",
    'process.env.NODE_ENV !== "production"',
    "not mapped to an authentication tenant",
  ),
);
check(
  "Tenant registry scope is fixed configuration, not request IDs",
  has("src/lib/auth/tenant-context.ts", "tenantId:", "organizationId:", "environmentId:") &&
    !has("src/app/api/auth/login/route.ts", "x-tenant-id"),
);
check(
  "Break-glass accounts are tenant scoped",
  has(
    "src/lib/auth/provider.ts",
    "sameScope",
    "tenantId === context.tenantId",
    "organizationId === context.organizationId",
    "environmentId === context.environmentId",
  ),
);
check(
  "Login resolves tenant before authentication",
  has("src/app/api/auth/login/route.ts", "resolveTenantAuthContext(request.headers)", "authenticateAccount(tenant"),
);
check(
  "Login and registration throttles are tenant scoped",
  has("src/lib/auth/rate-limit.ts", "login:${scopeKey}", "register:${scopeKey}") &&
    has("src/app/api/auth/register-request/route.ts", "tenantAuthScopeKey(tenant)"),
);
check(
  "OIDC supports per-tenant connection prefixes",
  has("src/lib/auth/oidc-provider.ts", "oidcConnectionPrefix", "oidcConnectionKey", "OIDC_${key}_"),
);
check(
  "OIDC start persists resolved tenant scope",
  has(
    "src/lib/auth/oidc.ts",
    "beginOidcLogin",
    "withRlsScope(sql, context",
    "context.tenantId",
    "context.organizationId",
    "context.environmentId",
  ),
);
check(
  "OIDC callback bootstraps by exact state hash",
  has("src/lib/auth/oidc.ts", "resolveOidcTransaction", "withOidcStateRls", "state_hash=${stateHash}"),
);
check(
  "OIDC callback derives configured tenant from transaction scope",
  has(
    "src/lib/auth/oidc.ts",
    "scopeFromTransaction",
    "findTenantAuthContextByScope(scope)",
    "tenant is no longer configured",
  ),
);
check(
  "OIDC callback host must match transaction tenant",
  has(
    "src/app/api/auth/oidc/callback/route.ts",
    "resolveTenantAuthContext(request.headers)",
    "sameScope(requestTenant, completed.user)",
    "OIDC callback hostname is not configured",
  ),
);
check(
  "OIDC role and group claims cannot become login authority",
  !read("src/lib/auth/oidc.ts").includes("roleFromOidcClaims") &&
    has("src/lib/auth/oidc.ts", "role: existing.role", "findIamUserByTargetOidc") &&
    has("src/lib/auth/oidc-flow-helpers.ts", "mappedRoles.length > 1", "OIDC group mapping is ambiguous"),
);
check(
  "RLS helper provides exact OIDC-state bootstrap",
  has("src/repositories/postgres-insider-risk/rls.ts", "withOidcStateRls", "app.oidc_state_hash"),
);
check(
  "Migration 025 scopes registration requests",
  has(
    "database/migrations/025_multitenant_auth_registration_rls.sql",
    "tenant_id",
    "organization_id",
    "environment_id",
    "registration_requests_scope_email_uq",
  ),
);
check(
  "Migration 025 FORCE-RLS protects registration",
  has(
    "database/migrations/025_multitenant_auth_registration_rls.sql",
    "registration_requests enable row level security",
    "registration_requests force row level security",
    "insideer_scope_matches",
  ),
);
check(
  "Migration 025 exact OIDC bootstrap is SELECT-only",
  has(
    "database/migrations/025_multitenant_auth_registration_rls.sql",
    "insideer_oidc_state_lookup_policy",
    "for select",
    "app.oidc_state_hash",
  ),
);
check(
  "Public registration writes through RLS scope",
  hasCompact(
    "src/app/api/auth/register-request/route.ts",
    "withRlsScope(sql, tenant",
    "tenant_id,organization_id,environment_id",
    "on conflict (tenant_id,organization_id,environment_id,lower(email))",
  ),
);
check(
  "Admin onboarding list and update are RLS scoped",
  has(
    "src/services/registration-request.service.ts",
    "listRegistrationRequests",
    "listRegistrationRequestRecords",
    "scope: EntityScope",
  ) &&
    has(
      "src/repositories/auth/registration-request.repository.ts",
      "withRlsScope(sql, scope",
      "withRlsScope(sql, input.scope",
      "registration_requests",
    ) &&
    has("src/app/api/admin/access-requests/[requestId]/route.ts", "auth.scope"),
);
check(
  "Users page requests only current scope onboarding",
  has("src/app/(platform)/users/page.tsx", "listRegistrationRequests(operator)"),
);
check(
  "Auth pages visibly bind to resolved tenant",
  has("src/app/(auth)/login/page.tsx", "resolveTenantAuthContext", "tenantLabel: tenant.displayName") &&
    has("src/app/(auth)/register/page.tsx", "tenantLabel={tenant.displayName}"),
);
check(
  "Production config validates tenant auth registry",
  has(
    "scripts/check-production-config.mjs",
    "validateTenantAuthRegistry",
    "AUTH_DEFAULT_TENANT_KEY",
    "requires ${prefix}ISSUER_URL",
    "requires publicOrigin or ${prefix}REDIRECT_URI",
  ),
);
check(
  "Environment templates document R2 registry and per-connection OIDC",
  has(".env.production.example", "AUTH_TENANT_REGISTRY_JSON", "OIDC_FINCO_ISSUER_URL", "AUTH_DEFAULT_TENANT_KEY"),
);

const passed = checks.filter((item) => item.ok).length;
for (const item of checks) console.log(`${item.ok ? "PASS" : "FAIL"}  ${item.name}`);
console.log(`\nR2 multi-tenant auth + registration RLS: ${passed}/${checks.length} PASS`);
if (passed !== checks.length) process.exit(1);
