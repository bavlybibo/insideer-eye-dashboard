import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const checks = [];
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const has = (rel, ...needles) => { const text = read(rel); return needles.every((needle) => text.includes(needle)); };
const check = (name, value) => checks.push({ name, ok: Boolean(value) });

check("R1 migration adds IAM authorization revision", has("database/migrations/024_auth_session_freshness.sql", "iam_users add column if not exists authz_version", "auth_sessions add column if not exists authz_version"));
check("R1 migration adds idle and last-seen columns", has("database/migrations/024_auth_session_freshness.sql", "idle_expires_at", "idle_timeout_seconds", "last_seen_at"));
check("R1 migration fails closed for pre-freshness sessions", has("database/migrations/024_auth_session_freshness.sql", "system:r1_migration", "session_freshness_migration"));
check("IAM authorization revision changes only on active or role changes", has("src/services/iam/directory.service.ts", "iam_users.active is distinct from excluded.active", "iam_users.role is distinct from excluded.role", "authz_version=case"));
check("IAM authorization changes revoke active sessions transactionally", has("src/services/iam/directory.service.ts", "update auth_sessions", "iam_authorization_changed", "iam_identity_deactivated", "revoked_by='system:iam'"));
check("OIDC session captures authoritative authz version", has("src/lib/auth/oidc.ts", "authzVersion: user.authzVersion") && has("src/app/api/auth/oidc/callback/route.ts", "completed.authzVersion"));
check("Break-glass session captures canonical directory authz version", has("src/app/api/auth/login/route.ts", "directoryUser?.authzVersion"));
check("Session verification checks absolute and idle expiry", has("src/lib/auth/session.ts", "absolute_session_expired", "idle_session_expired", "idleExpiresAt"));
check("Session verification fails closed on missing freshness metadata", has("src/lib/auth/session.ts", "session_freshness_metadata_missing"));
check("Session verification checks current IAM active state", has("src/lib/auth/session.ts", "findIamUserById", "iam_identity_inactive_or_missing"));
check("Session verification rejects authorization revision mismatch", has("src/lib/auth/session.ts", "identity.authzVersion !== session.authzVersion", "iam_authorization_version_changed"));
check("Session returns current IAM principal instead of stale snapshot", has("src/lib/auth/session.ts", "currentUser = iamUserToSessionUser(identity)", "return { user: currentUser"));
check("Last-seen writes are throttled", has("src/lib/auth/session.ts", "SESSION_TOUCH_INTERVAL_SECONDS", "shouldTouch"));
check("Idle expiry slides but is capped by absolute expiry", has("src/lib/auth/session.ts", "Math.min(", "session.idleTimeoutSeconds", "absoluteMs"));
check("Repository persists canonical freshness columns", has("src/repositories/postgres-insider-risk/session-store.ts", "last_seen_at", "idle_expires_at", "authz_version", "touchSession"));
check("Session governance exposes canonical idle and authorization state", has("src/services/platform/session-governance.service.ts", "idleExpiresAt", "authzVersion", "last_seen_at"));
check("Production config validates idle and touch policy", has("scripts/check-production-config.mjs", "SESSION_IDLE_TIMEOUT_MINUTES", "SESSION_REMEMBERED_IDLE_TIMEOUT_MINUTES", "SESSION_TOUCH_INTERVAL_SECONDS"));
check("Environment templates expose R1 session policy", has(".env.production.example", "SESSION_IDLE_TIMEOUT_MINUTES=\"30\"", "SESSION_REMEMBERED_IDLE_TIMEOUT_MINUTES=\"480\"", "SESSION_TOUCH_INTERVAL_SECONDS=\"300\""));

const passed = checks.filter((item) => item.ok).length;
for (const item of checks) console.log(`${item.ok ? "PASS" : "FAIL"}  ${item.name}`);
console.log(`\nR1 session freshness: ${passed}/${checks.length} PASS`);
if (passed !== checks.length) process.exit(1);
