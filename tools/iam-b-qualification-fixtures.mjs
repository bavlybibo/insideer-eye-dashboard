import postgres from "postgres";

const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl) throw new Error("DATABASE_URL is required for IAM-B qualification fixtures.");
const parsed = new URL(databaseUrl);
const database = decodeURIComponent(parsed.pathname.replace(/^\//u, ""));
if (!database.toLowerCase().includes("test")) {
  throw new Error(`Refusing IAM-B fixtures against non-test database '${database}'.`);
}

const sql = postgres(databaseUrl, {
  max: 1,
  ssl: process.env.DATABASE_SSL === "require" ? "require" : false,
});

const tenantId = "tenant_insideer_demo";
const organizationId = "org_finco_demo";
const environmentId = "env_production";
const roles = ["employee", "it_operator", "soc_analyst", "it_admin", "super_admin"];

try {
  const [posture] =
    await sql`select current_user as role, rolsuper, rolbypassrls from pg_roles where rolname=current_user`;
  if (!posture?.rolsuper || !posture?.rolbypassrls) {
    throw new Error("IAM-B qualification fixture setup requires deployment owner credentials.");
  }

  await sql.begin(async (tx) => {
    for (const role of roles) {
      const id = `iambq_${role}`;
      await tx`
        insert into iam_users (
          id,tenant_id,organization_id,environment_id,external_id,user_name,email,display_name,
          active,role,department,source,version,authz_version
        ) values (
          ${id},${tenantId},${organizationId},${environmentId},${`fixture:${role}`},${id},
          ${`${id}@qualification.invalid`},${`IAM-B ${role}`},true,${role},'Qualification','admin',1,1
        ) on conflict (id) do update set active=true,role=excluded.role,updated_at=now()
      `;
    }

    await tx`
      insert into iam_users (
        id,tenant_id,organization_id,environment_id,external_id,user_name,email,display_name,
        active,role,department,source,oidc_issuer,oidc_subject,version,authz_version
      ) values (
        'iambq_oidc',${tenantId},${organizationId},${environmentId},null,'iambq_oidc',
        'same-profile@qualification.invalid','IAM-B OIDC',true,'employee','Qualification','oidc',
        'https://issuer-a.qualification.invalid','subject-stable-a',1,1
      ) on conflict (id) do update set active=true,updated_at=now()
    `;
    await tx`
      insert into iam_users (
        id,tenant_id,organization_id,environment_id,external_id,user_name,email,display_name,
        active,role,department,source,version,authz_version
      ) values (
        'iambq_scim',${tenantId},${organizationId},${environmentId},'scim-user-1','iambq_scim',
        'iambq_scim@qualification.invalid','IAM-B SCIM',true,'employee','Qualification','scim',1,1
      ) on conflict (id) do update set active=true,updated_at=now()
    `;
    await tx`
      insert into iam_users (
        id,tenant_id,organization_id,environment_id,external_id,user_name,email,display_name,
        active,role,department,source,version,authz_version
      ) values (
        'iambq_break_glass',${tenantId},${organizationId},${environmentId},'break-glass-fixture',
        'iambq_break_glass','iambq_break_glass@qualification.invalid','IAM-B Break Glass',true,
        'it_admin','Qualification','local_break_glass',1,1
      ) on conflict (id) do update set active=true,updated_at=now()
    `;

    await tx`
      insert into iam_groups (
        id,tenant_id,organization_id,environment_id,external_id,display_name,source,ownership,state
      ) values (
        'iambq_scim_group',${tenantId},${organizationId},${environmentId},'scim-group-1',
        'IAM-B SCIM Qualification','SCIM','EXTERNAL','ACTIVE'
      ) on conflict (id) do update set state='ACTIVE',tombstoned_at=null,updated_at=now()
    `;
    await tx`
      insert into iam_group_memberships (
        tenant_id,organization_id,environment_id,group_id,user_id,source,ownership
      ) values (
        ${tenantId},${organizationId},${environmentId},'iambq_scim_group','iambq_scim','SCIM','EXTERNAL'
      ) on conflict do nothing
    `;

    await tx`
      insert into api_service_accounts (
        id,tenant_id,organization_id,environment_id,name,description,state,permissions,owner_id,created_at,updated_at
      ) values (
        'iambq_service',${tenantId},${organizationId},${environmentId},'IAM-B qualification service',
        'Disposable IAM-B test principal','active',${tx.json(["agents.view"])},'iambq_super_admin',now(),now()
      ) on conflict (id) do update set state='active',permissions=excluded.permissions,updated_at=now()
    `;
  });

  console.log(
    JSON.stringify(
      {
        state: "IAM_B_QUALIFICATION_FIXTURES_READY",
        database,
        legacyRolePrincipals: roles.length,
        oidcPrincipals: 1,
        scimPrincipals: 1,
        breakGlassPrincipals: 1,
        serviceAccounts: 1,
        groups: 1,
      },
      null,
      2,
    ),
  );
} finally {
  await sql.end();
}
