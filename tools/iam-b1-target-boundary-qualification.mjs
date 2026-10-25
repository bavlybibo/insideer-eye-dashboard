import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";

import postgres from "postgres";

const ownerUrl = process.env.TEST_DATABASE_OWNER_URL?.trim();
const baseUrl = process.env.IAM_B1_TARGET_BASE_URL?.trim();
if (!ownerUrl || !baseUrl) {
  throw new Error("TEST_DATABASE_OWNER_URL and IAM_B1_TARGET_BASE_URL are required.");
}
const database = decodeURIComponent(new URL(ownerUrl).pathname.replace(/^\//u, ""));
if (!database.toLowerCase().includes("test")) {
  throw new Error(`Refusing target-boundary qualification against non-test database '${database}'.`);
}

const sql = postgres(ownerUrl, { max: 1, ssl: false, idle_timeout: 5, connect_timeout: 5 });
const scope = {
  tenantId: "tenant_insideer_demo",
  organizationId: "org_finco_demo",
  environmentId: "env_production",
};
const createdSessions = [];

async function userFacts(userId) {
  const [row] = await sql`
    select u.id,u.email,u.display_name,u.role,u.department,u.authz_version,
           p.id as principal_id,m.id as membership_id,m.authority_revision
    from iam_users u
    join iam_principals p on p.tenant_id=u.tenant_id and p.compatibility_user_id=u.id
    join iam_memberships m on m.tenant_id=p.tenant_id and m.principal_id=p.id
    where u.tenant_id=${scope.tenantId} and u.id=${userId}
  `;
  assert.ok(row, `missing qualification user ${userId}`);
  return row;
}

async function createSession(userId, label) {
  const row = await userFacts(userId);
  const token = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const id = `iamb1_boundary_${label}_${Date.now()}`;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 60 * 60 * 1000);
  const idleExpiresAt = new Date(now.getTime() + 30 * 60 * 1000);
  const user = {
    ...scope,
    id: row.id,
    name: row.display_name,
    email: row.email,
    role: row.role,
    roleLabel: row.role,
    initials: row.display_name.split(/\s+/u).map((part) => part[0]).join("").slice(0, 2).toUpperCase(),
    department: row.department,
  };
  const record = {
    ...scope,
    id,
    tokenHash,
    user,
    createdAt: now.toISOString(),
    expiresAt: expiresAt.toISOString(),
    idleExpiresAt: idleExpiresAt.toISOString(),
    idleTimeoutSeconds: 1800,
    lastSeenAt: now.toISOString(),
    authzVersion: Number(row.authz_version),
    targetPrincipalId: row.principal_id,
    targetMembershipId: row.membership_id,
    targetAuthorityRevision: Number(row.authority_revision),
    authenticationMethod: "local",
    authenticatedAt: now.toISOString(),
    authenticationAmr: ["pwd"],
    mfaAuthenticated: false,
    authTimeVerified: false,
    rotationReason: "iam_b1_target_boundary_qualification",
  };
  await sql`
    insert into auth_sessions (
      id,token_hash,tenant_id,organization_id,environment_id,user_id,expires_at,idle_expires_at,
      idle_timeout_seconds,last_seen_at,authz_version,principal_id,membership_id,target_authority_revision,
      authentication_method,authenticated_at,authentication_amr,mfa_authenticated,auth_time_verified,record
    ) values (
      ${id},${tokenHash},${scope.tenantId},${scope.organizationId},${scope.environmentId},${row.id},
      ${expiresAt},${idleExpiresAt},1800,${now},${row.authz_version},${row.principal_id},${row.membership_id},
      ${row.authority_revision},'local',${now},${sql.json(["pwd"])},false,false,${sql.json(record)}
    )
  `;
  createdSessions.push(id);
  return token;
}

async function assignment(userId) {
  const [row] = await sql`
    select a.id,a.role_id,r.role_key
    from iam_role_assignments a
    join iam_principals p on p.tenant_id=a.tenant_id and p.id=a.principal_id
    join iam_roles r on r.tenant_id=a.tenant_id and r.id=a.role_id
    where a.tenant_id=${scope.tenantId} and p.compatibility_user_id=${userId}
      and a.subject_type='PRINCIPAL' and a.scope_type='ENVIRONMENT'
      and a.organization_id=${scope.organizationId} and a.environment_id=${scope.environmentId}
      and a.assignment_type='ACTIVE' and a.starts_at <= now()
      and (a.expires_at is null or a.expires_at > now())
  `;
  assert.ok(row, `missing production assignment for ${userId}`);
  return row;
}

async function roleId(roleKey) {
  const [row] = await sql`
    select id from iam_roles where tenant_id=${scope.tenantId} and role_key=${roleKey} and state='ACTIVE'
  `;
  assert.ok(row, `missing role ${roleKey}`);
  return row.id;
}

async function setAssignmentRole(assignmentId, roleIdValue) {
  await sql`update iam_role_assignments set role_id=${roleIdValue},updated_at=now() where id=${assignmentId}`;
}

async function assertBoundaries(label, token, expectedAllow) {
  const headers = { cookie: `insideer_eye_session=${token}`, "x-correlation-id": `iam-b1-${label}` };
  const api = await fetch(`${baseUrl}/api/users`, { headers, redirect: "manual" });
  const page = await fetch(`${baseUrl}/users`, { headers, redirect: "manual" });
  const [apiBody, pageBody] = await Promise.all([api.text(), page.text()]);
  if (expectedAllow) {
    assert.equal(api.status, 200, `${label}: API must allow; body=${apiBody.slice(0, 200)}`);
    assert.equal(page.status, 200, `${label}: page must allow`);
    assert.match(pageBody, />Users</u, `${label}: protected page content must render`);
  } else {
    assert.equal(api.status, 403, `${label}: API must deny`);
    const redirected = [303, 307, 308].includes(page.status)
      && /\/unauthorized$/u.test(page.headers.get("location") ?? "");
    const renderedDenial = page.status === 200
      && (
        pageBody.includes("Access is restricted")
        || (pageBody.includes("NEXT_REDIRECT") && pageBody.includes("/unauthorized"))
      );
    assert.ok(
      redirected || renderedDenial,
      `${label}: page boundary did not render/redirect to denial; status=${page.status}; location=${page.headers.get("location")}; body=${pageBody.slice(-500)}`,
    );
  }
  return { label, api: api.status, page: page.status, outcome: expectedAllow ? "ALLOW" : "DENY" };
}

const superAssignment = await assignment("iambq_super_admin");
const employeeAssignment = await assignment("iambq_employee");
const superRoleId = await roleId("super_admin_legacy");
const employeeRoleId = employeeAssignment.role_id;
const results = [];

try {
  await sql`delete from iam_authorization_decisions where correlation_id like 'iam-b1-legacy-%'`;
  await setAssignmentRole(superAssignment.id, superRoleId);
  results.push(await assertBoundaries("legacy-allow-target-allow", await createSession("iambq_super_admin", "aa"), true));

  await setAssignmentRole(superAssignment.id, employeeRoleId);
  results.push(await assertBoundaries("legacy-allow-target-deny", await createSession("iambq_super_admin", "ad"), false));

  await setAssignmentRole(employeeAssignment.id, superRoleId);
  results.push(await assertBoundaries("legacy-deny-target-allow", await createSession("iambq_employee", "da"), false));

  await setAssignmentRole(employeeAssignment.id, employeeRoleId);
  results.push(await assertBoundaries("legacy-deny-target-deny", await createSession("iambq_employee", "dd"), false));

  const parity = await sql`
    select correlation_id,legacy_effect,target_effect
    from iam_authorization_decisions
    where correlation_id in ('iam-b1-legacy-allow-target-deny','iam-b1-legacy-deny-target-allow')
    order by correlation_id
  `;
  assert.deepEqual(
    parity.map((row) => [row.correlation_id, row.legacy_effect, row.target_effect]),
    [
      ["iam-b1-legacy-allow-target-deny", "ALLOW", "DENY"],
      ["iam-b1-legacy-deny-target-allow", "DENY", "ALLOW"],
    ],
  );
  console.log(JSON.stringify({ state: "IAM_B1_TARGET_BOUNDARY_PASS", database, results, parity }, null, 2));
} finally {
  await setAssignmentRole(superAssignment.id, superAssignment.role_id);
  await setAssignmentRole(employeeAssignment.id, employeeAssignment.role_id);
  if (createdSessions.length) await sql`delete from auth_sessions where id in ${sql(createdSessions)}`;
  await sql.end();
}
