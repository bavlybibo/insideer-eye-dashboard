import { createHash } from "node:crypto";

import postgres from "postgres";

const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl) throw new Error("DATABASE_URL is required for IAM-C visual fixtures.");
if (!/iam_c_visual/iu.test(databaseUrl)) {
  throw new Error("IAM-C fixtures are restricted to a database whose name contains iam_c_visual.");
}

const sql = postgres(databaseUrl, { max: 1, ssl: false });
const tenantId = "tenant_insideer_demo";
const organizationId = "org_finco_demo";
const environmentId = "env_production";
const issuer = "https://login.insideer.example/iam-c-qa";
const hash = (value) => createHash("sha256").update(value).digest("hex");
const pad = (value) => String(value).padStart(3, "0");

try {
  const roles = await sql`select id,role_key from iam_roles where tenant_id=${tenantId}`;
  const roleByKey = new Map(roles.map((role) => [String(role.role_key), String(role.id)]));
  const providers = await sql`select id,kind from iam_identity_providers where tenant_id=${tenantId}`;
  const providerByKind = new Map(providers.map((provider) => [String(provider.kind), String(provider.id)]));
  const actorRows = await sql`
    select p.id from iam_principals p join iam_users u on u.id=p.compatibility_user_id
    where p.tenant_id=${tenantId} and u.role='super_admin' limit 1
  `;
  const actorId = String(actorRows[0]?.id ?? "");
  if (!actorId || !providerByKind.get("OIDC") || !providerByKind.get("SCIM") || !providerByKind.get("LOCAL")) {
    throw new Error("The IAM-B qualified actor and identity providers must exist before applying IAM-C fixtures.");
  }

  await sql.begin(async (tx) => {
    await tx`select set_config('app.tenant_id',${tenantId},true)`;
    await tx`select set_config('app.organization_id',${organizationId},true)`;
    await tx`select set_config('app.environment_id',${environmentId},true)`;

    const groupDefinitions = [
      ["grp_iamc_soc", "SOC Operations", "SCIM", "EXTERNAL", "SCIM"],
      ["grp_iamc_endpoint", "Endpoint Operations", "OIDC_CLAIM", "EXTERNAL", "OIDC"],
      ["grp_iamc_detection", "Detection Engineering", "SCIM", "EXTERNAL", "SCIM"],
      ["grp_iamc_audit", "Audit Reviewers", "LOCAL", "LOCAL", "LOCAL"],
      ["grp_iamc_support", "Support Operators", "LOCAL", "LOCAL", "LOCAL"],
      ["grp_iamc_identity", "Identity Administrators", "SCIM", "EXTERNAL", "SCIM"],
    ];
    for (const [id, displayName, source, ownership, providerKind] of groupDefinitions) {
      await tx`
        insert into iam_groups (
          id,tenant_id,organization_id,environment_id,external_id,display_name,
          source,ownership,state,provider_id,authority_revision,version
        ) values (
          ${id},${tenantId},${organizationId},${environmentId},
          ${ownership === "EXTERNAL" ? `external-${id}` : null},${displayName},
          ${source},${ownership},'ACTIVE',${providerByKind.get(providerKind)},1,1
        ) on conflict (id) do nothing
      `;
    }

    const roleKeys = ["employee_self_service", "soc_analyst", "endpoint_operator", "detection_engineer", "audit_reader", "tenant_identity_admin", "support_operator"];
    for (let index = 1; index <= 60; index += 1) {
      const suffix = pad(index);
      const userId = `usr_iamc_${suffix}`;
      const principalId = `prn_iamc_${suffix}`;
      const membershipId = `mem_iamc_${suffix}`;
      const source = index % 3 === 0 ? "scim" : index % 3 === 1 ? "oidc" : "admin";
      const providerKind = source === "scim" ? "SCIM" : source === "oidc" ? "OIDC" : "LOCAL";
      const disabled = index % 17 === 0;
      const membershipState = index % 19 === 0 ? "REVOKED" : index % 11 === 0 ? "SUSPENDED" : "ACTIVE";
      const displayName = `IAM QA User ${suffix}`;
      await tx`
        insert into iam_users (
          id,tenant_id,organization_id,environment_id,external_id,user_name,email,display_name,
          active,role,department,source,oidc_issuer,oidc_subject,locale,time_zone,last_login_at
        ) values (
          ${userId},${tenantId},${organizationId},${environmentId},${`iamc-ext-${suffix}`},
          ${`iam.qa.${suffix}`},${`iam.qa.${suffix}@example.invalid`},${displayName},${!disabled},
          ${index % 8 === 0 ? "it_admin" : index % 5 === 0 ? "soc_analyst" : "employee"},
          ${index % 4 === 0 ? "Security Engineering" : index % 4 === 1 ? "Finance" : index % 4 === 2 ? "Operations" : "Audit"},
          ${source},${source === "oidc" ? issuer : null},${source === "oidc" ? `subject-${suffix}` : null},
          'en-US','Africa/Cairo',now()-(${index}::text || ' hours')::interval
        ) on conflict (id) do nothing
      `;
      await tx`
        insert into iam_principals (id,tenant_id,kind,state,compatibility_user_id,authority_revision)
        values (${principalId},${tenantId},'USER',${disabled ? "DISABLED" : "ACTIVE"},${userId},1)
        on conflict (id) do nothing
      `;
      await tx`
        insert into iam_memberships (id,tenant_id,principal_id,state,authority_revision,suspended_at,revoked_at)
        values (
          ${membershipId},${tenantId},${principalId},${membershipState},1,
          ${membershipState === "SUSPENDED" ? new Date().toISOString() : null},
          ${membershipState === "REVOKED" ? new Date().toISOString() : null}
        ) on conflict (id) do nothing
      `;
      await tx`
        insert into iam_identities (
          id,tenant_id,principal_id,provider_id,kind,ownership,state,issuer,subject,external_id,profile_email
        ) values (
          ${`iid_iamc_${suffix}`},${tenantId},${principalId},${providerByKind.get(providerKind)},
          ${source === "oidc" ? "OIDC" : source === "scim" ? "SCIM" : "ADMIN"},
          ${source === "admin" ? "LOCAL" : "EXTERNAL"},${disabled ? "DISABLED" : "ACTIVE"},
          ${source === "oidc" ? issuer : null},${source === "oidc" ? `subject-${suffix}` : null},
          ${source === "oidc" ? null : `iamc-ext-${suffix}`},${`iam.qa.${suffix}@example.invalid`}
        ) on conflict (id) do nothing
      `;
      for (const [scopeSuffix, targetEnvironment] of [["prod", environmentId], ...(index % 4 === 0 ? [["stage", "env_staging"]] : []), ...(index % 9 === 0 ? [["lab", "env_research_lab"]] : [])]) {
        await tx`
          insert into iam_membership_scopes (id,tenant_id,membership_id,scope_type,organization_id,environment_id)
          values (${`msc_iamc_${suffix}_${scopeSuffix}`},${tenantId},${membershipId},'ENVIRONMENT',${organizationId},${targetEnvironment})
          on conflict (id) do nothing
        `;
      }
      const groupId = groupDefinitions[(index - 1) % groupDefinitions.length][0];
      const groupOwnership = groupDefinitions[(index - 1) % groupDefinitions.length][3];
      const groupSource = groupDefinitions[(index - 1) % groupDefinitions.length][2];
      await tx`
        insert into iam_group_memberships (
          tenant_id,organization_id,environment_id,group_id,user_id,source,ownership,version
        ) values (${tenantId},${organizationId},${environmentId},${groupId},${userId},${groupSource},${groupOwnership},1)
        on conflict do nothing
      `;
      const roleKey = roleKeys[(index - 1) % roleKeys.length];
      const roleId = roleByKey.get(roleKey);
      if (!roleId) throw new Error(`Missing role ${roleKey}.`);
      await tx`
        insert into iam_role_assignments (
          id,tenant_id,subject_type,principal_id,role_id,scope_type,organization_id,environment_id,
          created_by_principal_id,reason,starts_at,expires_at,version
        ) values (
          ${`ras_iamc_${suffix}`},${tenantId},'PRINCIPAL',${principalId},${roleId},'ENVIRONMENT',
          ${organizationId},${environmentId},${actorId},'IAM-C isolated visual qualification',
          now()-interval '7 days',${index % 7 === 0 ? new Date(Date.now() + index * 86_400_000).toISOString() : null},1
        ) on conflict (id) do nothing
      `;
    }

    const groupRoleKeys = ["soc_analyst", "endpoint_operator", "detection_engineer", "audit_reader", "support_operator", "tenant_identity_admin"];
    for (let index = 0; index < groupDefinitions.length; index += 1) {
      await tx`
        insert into iam_role_assignments (
          id,tenant_id,subject_type,group_id,role_id,scope_type,organization_id,environment_id,
          created_by_principal_id,reason,starts_at,version
        ) values (
          ${`rag_iamc_${pad(index + 1)}`},${tenantId},'GROUP',${groupDefinitions[index][0]},
          ${roleByKey.get(groupRoleKeys[index])},'ENVIRONMENT',${organizationId},${environmentId},
          ${actorId},'IAM-C group-derived authority qualification',now()-interval '14 days',1
        ) on conflict (id) do nothing
      `;
    }

    for (let index = 1; index <= 30; index += 1) {
      const suffix = pad(index);
      const membershipRows = await tx`select authority_revision from iam_memberships where id=${`mem_iamc_${suffix}`}`;
      const revision = Number(membershipRows[0]?.authority_revision ?? 1);
      const stale = index % 8 === 0;
      const revoked = index % 9 === 0;
      const createdAt = new Date(Date.now() - index * 3_600_000).toISOString();
      const expiresAt = new Date(Date.now() + (72 - index) * 3_600_000).toISOString();
      const record = {
        id: `ses_iamc_${suffix}`,
        tenantId, organizationId, environmentId,
        user: { id: `usr_iamc_${suffix}`, name: `IAM QA User ${suffix}` },
        createdAt, expiresAt, authenticationMethod: index % 3 === 0 ? "local" : "oidc",
        mfaAuthenticated: index % 4 !== 0,
      };
      await tx`
        insert into auth_sessions (
          id,token_hash,tenant_id,organization_id,environment_id,user_id,expires_at,revoked_at,record,
          created_at,revoked_by,revocation_reason,authz_version,last_seen_at,idle_expires_at,
          idle_timeout_seconds,authentication_method,authenticated_at,authentication_amr,mfa_authenticated,
          auth_time_verified,principal_id,membership_id,target_authority_revision,
          target_authority_stale_at,target_authority_stale_reason
        ) values (
          ${`ses_iamc_${suffix}`},${hash(`iam-c-session-${suffix}`)},${tenantId},${organizationId},${environmentId},
          ${`usr_iamc_${suffix}`},${expiresAt},${revoked ? new Date().toISOString() : null},${tx.json(record)},
          ${createdAt},${revoked ? actorId : null},${revoked ? "IAM-C qualification revocation" : null},1,
          now()-(${index}::text || ' minutes')::interval,now()+interval '30 minutes',1800,
          ${index % 3 === 0 ? "local" : "oidc"},${createdAt},${tx.json(index % 4 !== 0 ? ["pwd", "mfa"] : ["pwd"])},
          ${index % 4 !== 0},true,${`prn_iamc_${suffix}`},${`mem_iamc_${suffix}`},${stale ? Math.max(1, revision - 1) : revision},
          ${stale ? new Date().toISOString() : null},${stale ? "role_assignment_changed" : null}
        ) on conflict (id) do nothing
      `;
    }

    for (let index = 1; index <= 3; index += 1) {
      const suffix = pad(index);
      const accountId = `sa_iamc_${suffix}`;
      const principalId = `prn_iamc_service_${suffix}`;
      await tx`
        insert into api_service_accounts (
          id,tenant_id,organization_id,environment_id,name,description,state,permissions,owner_id,created_at,updated_at
        ) values (
          ${accountId},${tenantId},${organizationId},${environmentId},${`IAM-C Export ${suffix}`},
          'Disposable visual-qualification service identity','active',${tx.json(["audit.view"])},${actorId},now(),now()
        ) on conflict (id) do nothing
      `;
      await tx`
        insert into iam_principals (id,tenant_id,kind,state,service_account_id,authority_revision)
        values (${principalId},${tenantId},'SERVICE','ACTIVE',${accountId},1) on conflict (id) do nothing
      `;
      await tx`update api_service_accounts set principal_id=${principalId} where id=${accountId} and principal_id is null`;
      await tx`
        insert into api_service_account_credentials (
          id,tenant_id,organization_id,environment_id,service_account_id,key_id,secret_hash,secret_prefix,
          issued_at,expires_at,created_by
        ) values (
          ${`sac_iamc_${suffix}`},${tenantId},${organizationId},${environmentId},${accountId},${`sak_iamc_${suffix}`},
          ${hash(`disposable-${suffix}`)},${`qa${suffix}`},now()-interval '2 days',now()+(${index * 20}::text || ' days')::interval,${actorId}
        ) on conflict (id) do nothing
      `;
    }

    for (let index = 1; index <= 80; index += 1) {
      const suffix = pad(((index - 1) % 60) + 1);
      await tx`
        insert into security_audit_events (
          id,tenant_id,organization_id,environment_id,event_type,actor_id,occurred_at,outcome,record
        ) values (
          ${`aud_iamc_${pad(index)}`},${tenantId},${organizationId},${environmentId},
          ${index % 4 === 0 ? "auth.sessions_revoked" : index % 4 === 1 ? "iam.role_assigned" : index % 4 === 2 ? "iam.membership_reviewed" : "service_account.credential_rotated"},
          ${actorId},now()-(${index}::text || ' hours')::interval,'success',
          ${tx.json({ targetId: `prn_iamc_${suffix}`, correlationId: `corr_iamc_${pad(index)}`, details: { reason: "IAM-C isolated qualification history" } })}
        ) on conflict (tenant_id,id) do nothing
      `;
    }
  });

  const counts = await sql`
    select
      (select count(*)::int from iam_principals where id like 'prn_iamc_%') as principals,
      (select count(*)::int from iam_groups where id like 'grp_iamc_%') as groups,
      (select count(*)::int from iam_role_assignments where id like 'ra%_iamc_%') as assignments,
      (select count(*)::int from auth_sessions where id like 'ses_iamc_%') as sessions,
      (select count(*)::int from api_service_accounts where id like 'sa_iamc_%') as service_accounts,
      (select count(*)::int from security_audit_events where id like 'aud_iamc_%') as audit_events
  `;
  console.log(JSON.stringify({ state: "APPLIED", database: "iam_c_visual", ...counts[0] }, null, 2));
} finally {
  await sql.end();
}
