import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const failures = [];
const passes = [];
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const exists = (file) => fs.existsSync(path.join(root, file));
const check = (name, condition, detail = "") =>
  condition ? passes.push(name) : failures.push(`${name}${detail ? ` — ${detail}` : ""}`);
const pkg = JSON.parse(read("package.json"));

check(
  "R12 release identity",
  [
    "0.63.3-r12-production-runtime-closure",
    "0.63.3-r13.1-shell-navigation",
    "0.63.3-r13.5-product-language-states",
  ].includes(pkg.version),
);
check(
  "R12 audit is wired into quality",
  pkg.scripts?.["r12:runtime:audit"] === "node tools/r12-production-runtime-audit.mjs" &&
    pkg.scripts?.["verify:quality"]?.includes("r12:runtime:audit"),
);

for (const file of [
  "database/migrations/032_production_runtime_evidence.sql",
  "database/schema-head.json",
  "src/platform/runtime/readiness.ts",
  "src/app/api/health/live/route.ts",
  "src/app/api/health/ready/route.ts",
  "src/lib/auth/oidc-provider.ts",
  "src/lib/security/constant-time.ts",
  "src/lib/security/trusted-proxy.ts",
  "deployment/runtime.env.example",
  "deployment/migration.env.example",
  "deployment/ha-reference.compose.yml",
  "docs/R12-PRODUCTION-RUNTIME-CLOSURE.md",
  "tools/r12-oidc-production-pilot.mjs",
])
  check(`R12 artifact exists: ${file}`, exists(file));

const migration = read("database/migrations/032_production_runtime_evidence.sql");
check("runtime heartbeat table exists", migration.includes("create table if not exists platform_runtime_instances"));
check(
  "runtime heartbeat table is classified global",
  migration.includes("'platform_runtime_instances','global','platform_runtime'"),
);
check(
  "runtime heartbeat table revokes PUBLIC",
  migration.includes("revoke all on table platform_runtime_instances from public"),
);

const readiness = read("src/platform/runtime/readiness.ts");
for (const needle of [
  "rolsuper",
  "rolbypassrls",
  "pg_is_in_recovery()",
  "schemaHead.latestMigration",
  "relforcerowsecurity",
  "platform_runtime_instances",
  "DATABASE_READ_URL",
  "getPostgresReadClient",
  "DATABASE_URL",
  "owner-credential-boundary",
])
  check(`readiness evidence: ${needle}`, readiness.includes(needle));
check("external HA needs two observed instances", readiness.includes('topology() === "external-ha" ? 2 : 1'));
check("external HA needs standby evidence", readiness.includes("replica.reachable && replica.inRecovery === true"));
check("readiness fails on blocked checks", readiness.includes('checks.every((check) => check.state !== "blocked")'));

const live = read("src/app/api/health/live/route.ts");
const ready = read("src/app/api/health/ready/route.ts");
check("liveness is DB-independent", live.includes('status: "live"') && !live.includes("getPostgres"));
check("readiness is evidence-backed", ready.includes("getRuntimeReadinessEvidence") && ready.includes("503"));

const db = read("src/repositories/postgres-insider-risk/client.ts");
check(
  "production runtime does not fall back to owner URL",
  db.includes('process.env.NODE_ENV === "production" ? undefined : process.env.DATABASE_URL'),
);
check("read-only replica client exists", db.includes("getPostgresReadClient") && db.includes("DATABASE_READ_URL"));
check(
  "pool budget is bounded by deployment budget",
  db.includes("DATABASE_POOL_BUDGET") && db.includes("PLATFORM_INSTANCE_COUNT"),
);
for (const needle of [
  "statement_timeout",
  "lock_timeout",
  "idle_in_transaction_session_timeout",
  "max_lifetime",
  "connect_timeout",
  "idle_timeout",
  "application_name",
])
  check(`DB pool hardening: ${needle}`, db.includes(needle));

const compose = read("docker-compose.yml");
check("migration env is isolated", compose.includes("./deployment/migration.env"));
check("runtime env is isolated", compose.includes("./deployment/runtime.env"));
check("compose no longer loads app.env", !compose.includes("deployment/app.env"));
check("console readiness uses /health/ready", compose.includes("/api/health/ready"));
check("console instance identity is explicit", compose.includes("PLATFORM_INSTANCE_ID: dashboard-a"));

const docker = read("Dockerfile");
check(
  "pinned Node 22.16.0 image is used",
  docker.includes("node:22.16.0-alpine@sha256:41e4389f3d988d2ed55392df4db1420ad048ae53324a8e2b7c6d19508288107e"),
);
check(
  "builder has no DB owner URL",
  !docker.split("FROM base AS builder")[1].split("FROM base AS migrator")[0].includes("DATABASE_URL="),
);
check("migrator validates owner boundary", docker.includes("check-production-config.mjs --migration"));
check("runtime validates production boundary", docker.includes("check-production-config.mjs --production"));

const prodConfig = read("scripts/check-production-config.mjs");
check("production config requires runtime instance ID", prodConfig.includes('"PLATFORM_INSTANCE_ID"'));
check(
  "production config rejects owner DATABASE_URL",
  prodConfig.includes("must not be exposed to the production web runtime"),
);
check(
  "migration-only config mode exists",
  prodConfig.includes("migrationOnly") && prodConfig.includes("Migration configuration passed"),
);
check(
  "trusted proxy shared secret is required",
  prodConfig.includes("TRUST_PROXY_SHARED_SECRET") && prodConfig.includes("at least 32 characters"),
);
check(
  "OIDC provider host allowlist is validated",
  prodConfig.includes("PROVIDER_ALLOWED_HOSTS") && prodConfig.includes("exact hostnames only"),
);
check(
  "production OIDC rejects public client auth",
  prodConfig.includes("CLIENT_AUTH_METHOD=none is not allowed in production"),
);

const provider = read("src/lib/auth/oidc-provider.ts");
check("OIDC issuer and endpoints require HTTPS", provider.includes("must use HTTPS"));
check("OIDC discovery issuer is exact", provider.includes("OIDC discovery issuer mismatch"));
check("OIDC authorization code is required", provider.includes("Authorization Code support"));
check("OIDC PKCE S256 is required", provider.includes("PKCE S256 support"));
check(
  "OIDC signing algorithms are allowlisted",
  provider.includes("RS256") && provider.includes("PS256") && provider.includes("ES256"),
);
check(
  "OIDC server-side client auth is enforced",
  provider.includes("client_secret_basic") &&
    provider.includes("client_secret_post") &&
    provider.includes("Production OIDC requires server-side"),
);

const oidc = read("src/lib/auth/oidc.ts");
const oidcLines = oidc.split(/\r?\n/u).length;
check(
  "OIDC provider trust was split from flow module",
  oidc.includes('from "@/lib/auth/oidc-provider"') && oidcLines <= 320,
  `oidc.ts has ${oidcLines} lines`,
);
check("OIDC login uses PKCE S256", oidc.includes('code_challenge_method", "S256"'));
check(
  "ID-token verification receives configured algorithms",
  oidc.includes("allowedAlgorithms: oidcSigningAlgorithms(context)"),
);

const token = read("src/lib/auth/oidc-token.ts");
check(
  "ID-token verifier enforces configured signing algorithm",
  token.includes("expected.allowedAlgorithms.includes(header.alg)"),
);
check("ID-token verifier enforces issuer/audience", token.includes("claims.iss") && token.includes("claims.aud"));
check("ID-token verifier enforces nonce", token.includes("nonce_hash") || token.includes("nonce"));

const callback = read("src/app/api/auth/oidc/callback/route.ts");
check(
  "OIDC callback state comparison is constant-time",
  callback.includes("constantTimeEqualText(state, expectedState)"),
);
const proxy = read("src/lib/security/trusted-proxy.ts") + read("src/lib/security/trusted-proxy-core.ts");
check(
  "proxy trust uses shared-secret header",
  proxy.includes("x-insideer-proxy-secret") && proxy.includes("TRUST_PROXY_SHARED_SECRET"),
);
check("proxy secret comparison is constant-time", proxy.includes("constantTimeEqualText"));
const tenantContext = read("src/lib/auth/tenant-context.ts");
const rateLimit = read("src/lib/auth/rate-limit.ts");
check("forwarded host requires trusted proxy evidence", tenantContext.includes("trustedProxyHeaders"));
check("forwarded client IP requires trusted proxy evidence", rateLimit.includes("trustedProxyHeaders"));

const enterprise = read("src/services/platform/enterprise-platform.service.ts");
const socHealth = read("src/services/soc/platform-health.service.ts");
const adminHealth = read("src/app/api/admin/platform-health/route.ts");
check(
  "Enterprise Platform uses runtime evidence",
  enterprise.includes("getRuntimeReadinessEvidence") &&
    enterprise.includes('externalHaEvidence=topology==="external-ha"&&runtimeEvidence.ha.ready'),
);
check(
  "SOC Platform Health uses runtime evidence",
  socHealth.includes('id: "production-runtime"') && socHealth.includes("runtimeEvidence"),
);
check(
  "admin Platform Health uses runtime evidence",
  adminHealth.includes("getRuntimeReadinessEvidence") &&
    !adminHealth.includes('state: "connected", source: "PostgreSQL"'),
);

const verify = read("VERIFY-INSIDEER-EYE.ps1");
const setup = read("SETUP-LIVE.ps1");
check(
  "release verifier fails closed without lockfile",
  verify.includes("Committed package-lock.json is required") && !verify.includes("npm install --package-lock-only"),
);
check(
  "live setup fails closed without lockfile",
  setup.includes("Committed package-lock.json is required before setup") &&
    !setup.includes("npm install --package-lock-only"),
);
check(
  "live setup splits migration/runtime envs",
  setup.includes("deployment\\runtime.env") &&
    setup.includes("deployment\\migration.env") &&
    setup.includes("--migration") &&
    setup.includes("--production"),
);
check("live setup uses migration service", setup.includes("docker compose run --rm migrate"));

const productionPs = [
  "SETUP-LIVE.ps1",
  "VERIFY-INSIDEER-EYE.ps1",
  "BACKUP-DATABASE.ps1",
  "RESTORE-DATABASE.ps1",
  "TEST-RESTORE-DATABASE.ps1",
]
  .map((file) => `${file}\n${read(file)}`)
  .join("\n");
check("production PowerShell no longer uses Node 24", !/node:24|Node 24/iu.test(productionPs));
check(
  "production PowerShell uses pinned Node 22.16.0",
  productionPs.includes("node:22.16.0-alpine@sha256:41e4389f3d988d2ed55392df4db1420ad048ae53324a8e2b7c6d19508288107e"),
);

if (failures.length) {
  console.error(`R12 production runtime audit failed (${failures.length}):`);
  failures.forEach((failure) => console.error(`- ${failure}`));
  console.error(`Passed ${passes.length} checks before failure.`);
  process.exit(1);
}
console.log(`R12 production runtime audit passed (${passes.length}/${passes.length}).`);
