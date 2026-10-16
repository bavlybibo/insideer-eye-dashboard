import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, test } from "node:test";

import postgres from "postgres";

import { openTestDatabase, withScope } from "./helpers/database.mjs";

const runtime = openTestDatabase();
const ownerUrl = process.env.TEST_DATABASE_OWNER_URL?.trim();
if (!ownerUrl) throw new Error("TEST_DATABASE_OWNER_URL is required for IAM-B integration tests.");
const ownerDatabase = decodeURIComponent(new URL(ownerUrl).pathname.replace(/^\//u, ""));
if (!ownerDatabase.toLowerCase().includes("test")) throw new Error("IAM-B owner URL must target a test database.");
const owner = postgres(ownerUrl, { max: 2, ssl: false, idle_timeout: 5, connect_timeout: 5 });

after(async () => {
  await Promise.all([runtime.end(), owner.end()]);
});

const baseline = JSON.parse(readFileSync("contracts/iam-b-implementation-baseline-v1.json", "utf8"));
const catalog = JSON.parse(readFileSync("contracts/iam-permission-catalog-v1.json", "utf8"));
const tenantId = "tenant_insideer_demo";
const organizationId = "org_finco_demo";
const environments = ["env_production", "env_staging", "env_research_lab"];
const production = { tenantId, organizationId, environmentId: "env_production" };

function digestPermissions(values) {
  return createHash("sha256")
    .update(JSON.stringify([...values].sort()))
    .digest("hex");
}

async function targetPermissions(tx, userId, environmentId) {
  const rows = await tx`
    select distinct rp.permission_id
    from iam_principals p
    join iam_memberships m on m.tenant_id=p.tenant_id and m.principal_id=p.id
    join iam_membership_scopes ms on ms.tenant_id=m.tenant_id and ms.membership_id=m.id
    join iam_role_assignments a on a.tenant_id=p.tenant_id and a.principal_id=p.id and a.subject_type='PRINCIPAL'
    join iam_roles r on r.tenant_id=a.tenant_id and r.id=a.role_id
    join iam_role_permissions rp on rp.tenant_id=r.tenant_id and rp.role_id=r.id
    where p.tenant_id=${tenantId} and p.compatibility_user_id=${userId}
      and p.state='ACTIVE' and m.state='ACTIVE' and r.state='ACTIVE'
      and ms.scope_type='ENVIRONMENT' and ms.organization_id=${organizationId}
      and ms.environment_id=${environmentId}
      and a.assignment_type='ACTIVE' and a.scope_type='ENVIRONMENT'
      and a.organization_id=${organizationId} and a.environment_id=${environmentId}
      and a.starts_at<=now() and (a.expires_at is null or a.expires_at>now())
    order by rp.permission_id
  `;
  return rows.map((row) => row.permission_id);
}

async function principalBinding(userId) {
  const [row] = await owner`
    select p.id as principal_id,m.id as membership_id,m.authority_revision
    from iam_principals p join iam_memberships m on m.tenant_id=p.tenant_id and m.principal_id=p.id
    where p.tenant_id=${tenantId} and p.compatibility_user_id=${userId}
  `;
  assert.ok(row, `missing target binding for ${userId}`);
  return row;
}

async function createQualificationSession(userId, label) {
  const binding = await principalBinding(userId);
  const sessionId = `iambq_session_${label}_${Date.now()}`;
  await withScope(
    runtime,
    production,
    (tx) => tx`
    insert into auth_sessions (
      id,token_hash,tenant_id,organization_id,environment_id,user_id,expires_at,idle_expires_at,
      idle_timeout_seconds,last_seen_at,authz_version,principal_id,membership_id,target_authority_revision,
      authentication_method,authenticated_at,authentication_amr,mfa_authenticated,auth_time_verified,record
    ) values (
      ${sessionId},${createHash("sha256").update(sessionId).digest("hex")},${tenantId},${organizationId},
      'env_production',${userId},now()+interval '1 hour',now()+interval '30 minutes',1800,now(),1,
      ${binding.principal_id},${binding.membership_id},${binding.authority_revision},'local',now(),
      ${tx.json(["pwd"])},false,false,${tx.json({ qualification: "IAM-B" })}
    )
  `,
  );
  return { sessionId, ...binding };
}

async function assertSessionStale(sessionId, expectedReason) {
  const [row] = await withScope(
    runtime,
    production,
    (tx) => tx`
    select target_authority_stale_at::text,target_authority_stale_reason
    from auth_sessions where id=${sessionId}
  `,
  );
  assert.ok(row?.target_authority_stale_at, `${expectedReason}: session was not marked stale`);
  assert.equal(row.target_authority_stale_reason, expectedReason);
  await withScope(runtime, production, (tx) => tx`delete from auth_sessions where id=${sessionId}`);
}

test("IAM-B runs through the real NOBYPASSRLS runtime role with FORCE RLS", async () => {
  const [role] =
    await runtime`select current_user as role,rolsuper,rolbypassrls from pg_roles where rolname=current_user`;
  assert.equal(role.role, "insideer_runtime");
  assert.equal(role.rolsuper, false);
  assert.equal(role.rolbypassrls, false);
  const tables = [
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
  ];
  const rows = await runtime`
    select relname,relrowsecurity,relforcerowsecurity from pg_class
    where relnamespace='public'::regnamespace and relname in ${runtime(tables)}
  `;
  assert.equal(rows.length, tables.length);
  for (const row of rows) {
    assert.equal(row.relrowsecurity, true, `${row.relname} must enable RLS`);
    assert.equal(row.relforcerowsecurity, true, `${row.relname} must FORCE RLS`);
  }
});

test("IAM-B legacy-role x 96-permission x 3-environment parity is exact", async () => {
  let comparisons = 0;
  for (const [role, expected] of Object.entries(baseline.legacy_roles)) {
    for (const environmentId of environments) {
      const actual = await withScope(runtime, { tenantId, organizationId, environmentId }, (tx) =>
        targetPermissions(tx, `iambq_${role}`, environmentId),
      );
      assert.equal(actual.length, expected.permission_count, `${role}/${environmentId}: permission count`);
      assert.equal(digestPermissions(actual), expected.sha256, `${role}/${environmentId}: permission hash`);
      comparisons += catalog.permissions.length;
    }
  }
  assert.equal(comparisons, 5 * 96 * 3);
});

test("IAM-B active-principal parity has no target ALLOW expansion or DENY regression", async () => {
  const active = await owner`
    select id,role from iam_users where tenant_id=${tenantId} and active=true order by id
  `;
  assert.equal(active.length, 8, "every active isolated-copy human principal must be included");
  let compared = 0;
  for (const { id: userId, role } of active) {
    const expected = baseline.legacy_roles[role];
    for (const environmentId of environments) {
      const actual = await withScope(runtime, { tenantId, organizationId, environmentId }, (tx) =>
        targetPermissions(tx, userId, environmentId),
      );
      assert.equal(digestPermissions(actual), expected.sha256, `${userId}/${environmentId}`);
      compared += 96;
    }
  }
  assert.equal(compared, active.length * 96 * environments.length);
});

test("IAM-B exact-scope RLS denies cross-tenant, cross-org, cross-environment, and receipt mismatch", async () => {
  const prod = await withScope(
    runtime,
    production,
    (tx) => tx`
    select environment_id from iam_role_assignments where scope_type='ENVIRONMENT'
  `,
  );
  assert.ok(prod.length > 0);
  assert.ok(prod.every((row) => row.environment_id === "env_production"));
  const wrongEnvironment = await withScope(
    runtime,
    { ...production, environmentId: "env_unknown" },
    (tx) => tx`
    select id from iam_role_assignments where scope_type='ENVIRONMENT'
  `,
  );
  assert.equal(wrongEnvironment.length, 0);
  const wrongOrganization = await withScope(
    runtime,
    { ...production, organizationId: "org_other" },
    (tx) => tx`
    select id from iam_membership_scopes
  `,
  );
  assert.equal(wrongOrganization.length, 0);
  const wrongTenant = await withScope(
    runtime,
    { ...production, tenantId: "tenant_other" },
    (tx) => tx`
    select id from iam_principals
  `,
  );
  assert.equal(wrongTenant.length, 0);
  await assert.rejects(
    withScope(
      runtime,
      production,
      (tx) => tx`
      insert into iam_authorization_decisions (
        id,tenant_id,organization_id,environment_id,principal_kind,permission_id,legacy_effect,target_effect,
        reason_code,scope_hash,catalog_version,correlation_id,operation_kind
      ) values (
        'iambq_scope_mismatch',${tenantId},${organizationId},'env_staging','USER','dashboard.view','DENY','DENY',
        'RESOURCE_SCOPE_MISMATCH',${"0".repeat(64)},'1.0.0','iambq','READ'
      )
    `,
    ),
    /row-level security/u,
  );
});

test("IAM-B decision receipts are append-only for the runtime role", async () => {
  const decisionId = `iambq_decision_${Date.now()}`;
  await withScope(
    runtime,
    production,
    (tx) => tx`
    insert into iam_authorization_decisions (
      id,tenant_id,organization_id,environment_id,principal_kind,permission_id,legacy_effect,target_effect,
      reason_code,scope_hash,catalog_version,correlation_id,operation_kind
    ) values (
      ${decisionId},${tenantId},${organizationId},'env_production','USER','dashboard.view','ALLOW','ALLOW',
      'AUTHORIZED',${"1".repeat(64)},'1.0.0','iambq-append-only','READ'
    )
  `,
  );
  await assert.rejects(
    withScope(
      runtime,
      production,
      (tx) => tx`update iam_authorization_decisions set reason_code='changed' where id=${decisionId}`,
    ),
    /permission denied/u,
  );
  await assert.rejects(
    withScope(runtime, production, (tx) => tx`delete from iam_authorization_decisions where id=${decisionId}`),
    /permission denied/u,
  );
  const contextDecisionId = `iambq_context_${Date.now()}`;
  await withScope(
    runtime,
    production,
    (tx) => tx`
      insert into iam_authorization_decisions (
        id,tenant_id,organization_id,environment_id,principal_kind,permission_id,legacy_effect,target_effect,
        reason_code,scope_hash,catalog_version,correlation_id,operation_kind,authentication_context_summary
      ) values (
        ${contextDecisionId},${tenantId},${organizationId},'env_production','USER','dashboard.view','ALLOW','ALLOW',
        'AUTHORIZED',${"2".repeat(64)},'1.0.0','iambq-context','PRIVILEGED',
        ${tx.json({ interactive: true, method: "oidc", mfa: true, stepUpPurpose: "remote_elevation" })}
      )
    `,
  );
  const [stored] = await withScope(
    runtime,
    production,
    (tx) => tx`select authentication_context_summary from iam_authorization_decisions where id=${contextDecisionId}`,
  );
  assert.deepEqual(stored.authentication_context_summary, {
    interactive: true,
    method: "oidc",
    mfa: true,
    stepUpPurpose: "remote_elevation",
  });
  await assert.rejects(
    withScope(
      runtime,
      production,
      (tx) => tx`
        insert into iam_authorization_decisions (
          id,tenant_id,organization_id,environment_id,principal_kind,permission_id,legacy_effect,target_effect,
          reason_code,scope_hash,catalog_version,correlation_id,operation_kind,authentication_context_summary
        ) values (
          'iambq_secret_context',${tenantId},${organizationId},'env_production','USER','dashboard.view','DENY','DENY',
          'AUTHENTICATION_REQUIRED',${"3".repeat(64)},'1.0.0','iambq-secret','READ',
          ${tx.json({ interactive: true, method: "oidc", token: "forbidden" })}
        )
      `,
    ),
    /check constraint/u,
  );
});

test("IAM-B OIDC and SCIM compatibility cannot inject target roles", async () => {
  for (const userId of ["iambq_oidc", "iambq_scim"]) {
    await withScope(runtime, production, (tx) => tx`update iam_users set role='super_admin' where id=${userId}`);
    const actual = await withScope(runtime, production, (tx) => targetPermissions(tx, userId, "env_production"));
    assert.equal(digestPermissions(actual), baseline.legacy_roles.employee.sha256);
    await withScope(runtime, production, (tx) => tx`update iam_users set role='employee' where id=${userId}`);
  }
  const [oidcProvider] = await owner`select id from iam_identity_providers where tenant_id=${tenantId} and kind='OIDC'`;
  const breakGlass = await principalBinding("iambq_break_glass");
  await assert.rejects(
    owner`
    insert into iam_identities (
      id,tenant_id,principal_id,provider_id,kind,ownership,state,issuer,subject,profile_email
    ) values (
      'iambq_bad_break_glass_oidc',${tenantId},${breakGlass.principal_id},${oidcProvider.id},'OIDC','EXTERNAL',
      'ACTIVE','https://issuer-a.qualification.invalid','forged-break-glass','same-profile@qualification.invalid'
    )
  `,
    /External identities may bind only USER principals|BREAK_GLASS principals reject/u,
  );
  await assert.rejects(
    owner`
    insert into iam_group_memberships (
      tenant_id,organization_id,environment_id,group_id,user_id,source,ownership
    ) values (${tenantId},${organizationId},'env_production','iambq_scim_group','iambq_break_glass','SCIM','EXTERNAL')
  `,
    /BREAK_GLASS principals reject group membership/u,
  );
  await assert.rejects(
    owner`
    update iam_groups set external_id='mutated-external-id' where id='iambq_scim_group'
  `,
    /Externally-owned group identity is immutable/u,
  );
});

test("IAM-B OIDC identities are provider, issuer, and subject bound without email merging", async () => {
  const exact = await withScope(
    runtime,
    production,
    (tx) => tx`
      select p.compatibility_user_id
      from iam_identities i
      join iam_identity_providers ip on ip.tenant_id=i.tenant_id and ip.id=i.provider_id
      join iam_principals p on p.tenant_id=i.tenant_id and p.id=i.principal_id
      where i.kind='OIDC' and ip.kind='OIDC'
        and ip.issuer='https://issuer-a.qualification.invalid'
        and i.issuer='https://issuer-a.qualification.invalid' and i.subject='subject-stable-a'
    `,
  );
  assert.deepEqual(exact.map((row) => row.compatibility_user_id), ["iambq_oidc"]);
  const sameEmailWrongSubject = await withScope(
    runtime,
    production,
    (tx) => tx`
      select p.compatibility_user_id
      from iam_identities i
      join iam_identity_providers ip on ip.tenant_id=i.tenant_id and ip.id=i.provider_id
      join iam_principals p on p.tenant_id=i.tenant_id and p.id=i.principal_id
      where i.profile_email='same-profile@qualification.invalid'
        and ip.issuer='https://issuer-a.qualification.invalid' and i.subject='different-subject'
    `,
  );
  assert.equal(sameEmailWrongSubject.length, 0);
  const sameSubjectWrongIssuer = await withScope(
    runtime,
    production,
    (tx) => tx`
      select i.id from iam_identities i
      join iam_identity_providers ip on ip.tenant_id=i.tenant_id and ip.id=i.provider_id
      where ip.issuer='https://issuer-b.qualification.invalid' and i.subject='subject-stable-a'
    `,
  );
  assert.equal(sameSubjectWrongIssuer.length, 0);
});

test("IAM-B rejects wildcard, unknown, and cross-tenant authority references", async () => {
  await assert.rejects(
    owner`
    insert into iam_permissions (
      tenant_id,id,domain,description,privileged,allowed_scope_types,audit_required,policy_required,
      service_account_compatible,catalog_version
    ) values (${tenantId},'admin.*','admin','invalid',false,'["environment"]',false,false,false,'1.0.0')
  `,
    /check constraint/u,
  );
  const [role] = await owner`select id from iam_roles where tenant_id=${tenantId} and role_key='employee_self_service'`;
  await assert.rejects(
    owner`
    insert into iam_role_permissions (tenant_id,role_id,permission_id)
    values (${tenantId},${role.id},'unknown.permission')
  `,
    /foreign key constraint/u,
  );
  await assert.rejects(
    owner`
    insert into iam_principals (id,tenant_id,kind,state,compatibility_user_id)
    values ('iambq_cross_tenant','tenant_other','USER','ACTIVE','iambq_employee')
  `,
    /foreign key constraint/u,
  );
});

test("IAM-B authority mutations atomically bump revision and stale bound sessions", async () => {
  let session = await createQualificationSession("iambq_employee", "membership");
  await withScope(
    runtime,
    production,
    (tx) => tx`update iam_memberships set state='SUSPENDED' where id=${session.membership_id}`,
  );
  await assertSessionStale(session.sessionId, "membership_state_changed");
  await withScope(
    runtime,
    production,
    (tx) => tx`update iam_memberships set state='ACTIVE' where id=${session.membership_id}`,
  );

  session = await createQualificationSession("iambq_employee", "scope");
  const [removedScope] = await withScope(
    runtime,
    production,
    (tx) => tx`
    delete from iam_membership_scopes
    where membership_id=${session.membership_id} and scope_type='ENVIRONMENT' and environment_id='env_production'
    returning *
  `,
  );
  await assertSessionStale(session.sessionId, "membership_scope_changed");
  await withScope(
    runtime,
    production,
    (tx) => tx`
    insert into iam_membership_scopes (id,tenant_id,membership_id,scope_type,organization_id,environment_id,created_at)
    values (${removedScope.id},${removedScope.tenant_id},${removedScope.membership_id},${removedScope.scope_type},
      ${removedScope.organization_id},${removedScope.environment_id},${removedScope.created_at})
  `,
  );

  session = await createQualificationSession("iambq_employee", "assignment");
  const [removedAssignment] = await withScope(
    runtime,
    production,
    (tx) => tx`
    delete from iam_role_assignments
    where principal_id=${session.principal_id} and scope_type='ENVIRONMENT' and environment_id='env_production'
    returning *
  `,
  );
  await assertSessionStale(session.sessionId, "role_assignment_changed");
  await withScope(
    runtime,
    production,
    (tx) => tx`
    insert into iam_role_assignments (
      id,tenant_id,subject_type,principal_id,group_id,role_id,scope_type,organization_id,environment_id,
      assignment_type,created_by_principal_id,reason,starts_at,expires_at,version,created_at,updated_at
    ) values (
      ${removedAssignment.id},${removedAssignment.tenant_id},${removedAssignment.subject_type},
      ${removedAssignment.principal_id},${removedAssignment.group_id},${removedAssignment.role_id},
      ${removedAssignment.scope_type},${removedAssignment.organization_id},${removedAssignment.environment_id},
      ${removedAssignment.assignment_type},${removedAssignment.created_by_principal_id},${removedAssignment.reason},
      ${removedAssignment.starts_at},${removedAssignment.expires_at},${removedAssignment.version},
      ${removedAssignment.created_at},${removedAssignment.updated_at}
    )
  `,
  );

  session = await createQualificationSession("iambq_scim", "group");
  await withScope(
    runtime,
    production,
    (tx) => tx`
    delete from iam_group_memberships where group_id='iambq_scim_group' and user_id='iambq_scim'
  `,
  );
  await assertSessionStale(session.sessionId, "group_membership_changed");
  await withScope(
    runtime,
    production,
    (tx) => tx`
    insert into iam_group_memberships (
      tenant_id,organization_id,environment_id,group_id,user_id,source,ownership
    ) values (${tenantId},${organizationId},'env_production','iambq_scim_group','iambq_scim','SCIM','EXTERNAL')
  `,
  );

  session = await createQualificationSession("iambq_employee", "role_permission");
  const [employeeRole] = await withScope(
    runtime,
    production,
    (tx) => tx`
    select id from iam_roles where role_key='employee_self_service'
  `,
  );
  await withScope(
    runtime,
    production,
    (tx) => tx`
    delete from iam_role_permissions where role_id=${employeeRole.id} and permission_id='employee.portal'
  `,
  );
  await assertSessionStale(session.sessionId, "role_permission_changed");
  await withScope(
    runtime,
    production,
    (tx) => tx`
    insert into iam_role_permissions (tenant_id,role_id,permission_id)
    values (${tenantId},${employeeRole.id},'employee.portal')
  `,
  );

  session = await createQualificationSession("iambq_scim", "legacy_active");
  await withScope(runtime, production, (tx) => tx`update iam_users set active=false where id='iambq_scim'`);
  await assertSessionStale(session.sessionId, "principal_state_changed");
  await withScope(runtime, production, (tx) => tx`update iam_users set active=true where id='iambq_scim'`);

  session = await createQualificationSession("iambq_break_glass", "break_glass_disable");
  await withScope(runtime, production, (tx) => tx`update iam_users set active=false where id='iambq_break_glass'`);
  await assertSessionStale(session.sessionId, "principal_state_changed");
  await withScope(runtime, production, (tx) => tx`update iam_users set active=true where id='iambq_break_glass'`);
});

test("IAM-B service-account lifecycle disables and restores the SERVICE principal", async () => {
  await withScope(
    runtime,
    production,
    (tx) => tx`update api_service_accounts set state='disabled' where id='iambq_service'`,
  );
  let [principal] = await withScope(
    runtime,
    production,
    (tx) => tx`
    select state from iam_principals where service_account_id='iambq_service'
  `,
  );
  assert.equal(principal.state, "DISABLED");
  await withScope(
    runtime,
    production,
    (tx) => tx`update api_service_accounts set state='active' where id='iambq_service'`,
  );
  [principal] = await withScope(
    runtime,
    production,
    (tx) => tx`
    select state from iam_principals where service_account_id='iambq_service'
  `,
  );
  assert.equal(principal.state, "ACTIVE");
});

test("IAM-B bounded authority races settle fail-closed", async () => {
  let session = await createQualificationSession("iambq_employee", "race_assignment");
  const [employeeAssignment] = await withScope(
    runtime,
    production,
    (tx) => tx`
      select id,expires_at from iam_role_assignments
      where principal_id=${session.principal_id} and environment_id='env_production'
      limit 1
    `,
  );
  await Promise.all([
    withScope(runtime, production, (tx) => targetPermissions(tx, "iambq_employee", "env_production")),
    withScope(
      runtime,
      production,
      (tx) => tx`update iam_role_assignments set expires_at=now()-interval '1 second' where id=${employeeAssignment.id}`,
    ),
  ]);
  const afterExpiry = await withScope(runtime, production, (tx) =>
    targetPermissions(tx, "iambq_employee", "env_production"),
  );
  assert.equal(afterExpiry.length, 0, "assignment-expiry race must settle denied");
  await assertSessionStale(session.sessionId, "role_assignment_changed");
  await withScope(
    runtime,
    production,
    (tx) => tx`update iam_role_assignments set expires_at=${employeeAssignment.expires_at} where id=${employeeAssignment.id}`,
  );

  session = await createQualificationSession("iambq_employee", "race_suspend");
  await Promise.all([
    withScope(
      runtime,
      production,
      (tx) => tx`select target_authority_revision from auth_sessions where id=${session.sessionId}`,
    ),
    withScope(
      runtime,
      production,
      (tx) => tx`update iam_memberships set state='SUSPENDED' where id=${session.membership_id}`,
    ),
  ]);
  const [suspended] = await withScope(
    runtime,
    production,
    (tx) => tx`select state from iam_memberships where id=${session.membership_id}`,
  );
  assert.equal(suspended.state, "SUSPENDED");
  await assertSessionStale(session.sessionId, "membership_state_changed");
  await withScope(
    runtime,
    production,
    (tx) => tx`update iam_memberships set state='ACTIVE' where id=${session.membership_id}`,
  );

  session = await createQualificationSession("iambq_scim", "race_scim_deactivate");
  await Promise.all([
    withScope(runtime, production, (tx) => tx`select active from iam_users where id='iambq_scim'`),
    withScope(runtime, production, (tx) => tx`update iam_users set active=false where id='iambq_scim'`),
  ]);
  const [disabledPrincipal] = await withScope(
    runtime,
    production,
    (tx) => tx`select state from iam_principals where compatibility_user_id='iambq_scim'`,
  );
  assert.equal(disabledPrincipal.state, "DISABLED", "SCIM deactivation race must settle disabled");
  await assertSessionStale(session.sessionId, "principal_state_changed");
  await withScope(runtime, production, (tx) => tx`update iam_users set active=true where id='iambq_scim'`);

  session = await createQualificationSession("iambq_scim", "race_group_remove");
  await Promise.all([
    withScope(runtime, production, (tx) => targetPermissions(tx, "iambq_scim", "env_production")),
    withScope(
      runtime,
      production,
      (tx) => tx`delete from iam_group_memberships where group_id='iambq_scim_group' and user_id='iambq_scim'`,
    ),
  ]);
  await assertSessionStale(session.sessionId, "group_membership_changed");
  await withScope(
    runtime,
    production,
    (tx) => tx`
      insert into iam_group_memberships (
        tenant_id,organization_id,environment_id,group_id,user_id,source,ownership
      ) values (${tenantId},${organizationId},'env_production','iambq_scim_group','iambq_scim','SCIM','EXTERNAL')
    `,
  );
});
