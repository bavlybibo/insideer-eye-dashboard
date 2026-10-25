import { createHash, randomBytes, randomUUID } from "node:crypto";

import postgres from "postgres";

const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl || !/iam_c_visual/iu.test(databaseUrl)) {
  throw new Error("IAM-C browser sessions are restricted to an iam_c_visual database.");
}
const userId = process.env.IAM_C_BROWSER_USER_ID?.trim() || "iambq_super_admin";
const sql = postgres(databaseUrl, { max: 1, ssl: false });

try {
  const rows = await sql`
    select u.*,p.id as principal_id,m.id as membership_id,m.authority_revision
    from iam_users u
    join iam_principals p on p.tenant_id=u.tenant_id and p.compatibility_user_id=u.id
    join iam_memberships m on m.tenant_id=p.tenant_id and m.principal_id=p.id
    where u.id=${userId} and u.active=true and p.state='ACTIVE' and m.state='ACTIVE'
    limit 1
  `;
  const row = rows[0];
  if (!row) throw new Error("The requested qualified browser principal is unavailable.");
  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 4 * 60 * 60 * 1000).toISOString();
  const idleExpiresAt = new Date(now.getTime() + 60 * 60 * 1000).toISOString();
  const sessionId = `ses_iamc_browser_${randomUUID()}`;
  const user = {
    id: String(row.id),
    name: String(row.display_name),
    email: String(row.email),
    role: String(row.role),
    roleLabel: "Super Administrator",
    initials: "QA",
    department: String(row.department),
    tenantId: String(row.tenant_id),
    organizationId: String(row.organization_id),
    environmentId: String(row.environment_id),
  };
  const record = {
    ...user,
    id: sessionId,
    tokenHash: createHash("sha256").update(token).digest("hex"),
    user,
    createdAt: now.toISOString(),
    expiresAt,
    idleExpiresAt,
    idleTimeoutSeconds: 3600,
    lastSeenAt: now.toISOString(),
    authzVersion: Number(row.authz_version),
    targetPrincipalId: String(row.principal_id),
    targetMembershipId: String(row.membership_id),
    targetAuthorityRevision: Number(row.authority_revision),
    authenticationMethod: "oidc",
    authenticatedAt: now.toISOString(),
    authenticationAmr: ["pwd", "mfa"],
    mfaAuthenticated: true,
    authTimeVerified: true,
    rotationReason: "iam_c_browser_qualification",
  };
  await sql.begin(async (tx) => {
    await tx`select set_config('app.tenant_id',${row.tenant_id},true)`;
    await tx`select set_config('app.organization_id',${row.organization_id},true)`;
    await tx`select set_config('app.environment_id',${row.environment_id},true)`;
    await tx`
      insert into auth_sessions (
        id,token_hash,tenant_id,organization_id,environment_id,user_id,expires_at,record,created_at,
        authz_version,last_seen_at,idle_expires_at,idle_timeout_seconds,authentication_method,
        authenticated_at,authentication_amr,mfa_authenticated,auth_time_verified,
        principal_id,membership_id,target_authority_revision
      ) values (
        ${sessionId},${record.tokenHash},${row.tenant_id},${row.organization_id},${row.environment_id},
        ${row.id},${expiresAt},${tx.json(record)},${now.toISOString()},${row.authz_version},${now.toISOString()},
        ${idleExpiresAt},3600,'oidc',${now.toISOString()},${tx.json(["pwd","mfa"])},true,true,
        ${row.principal_id},${row.membership_id},${row.authority_revision}
      )
    `;
  });
  console.log(JSON.stringify({ token, sessionId, expiresAt, userId, principalId: row.principal_id }, null, 2));
} finally {
  await sql.end();
}
