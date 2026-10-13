import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import postgres from "postgres";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl) throw new Error("DATABASE_URL is required for the owner-only IAM-B backfill.");

const readJson = async (relativePath) => JSON.parse(await readFile(join(root, relativePath), "utf8"));
const permissionCatalog = await readJson("contracts/iam-permission-catalog-v1.json");
const roleCatalog = await readJson("contracts/iam-role-catalog-v1.json");
const { ROLE_PERMISSIONS } = await import(pathToFileURL(join(root, "src/config/rbac.ts")).href);
const { CONTROL_PLANE_ENVIRONMENTS } = await import(pathToFileURL(join(root, "src/config/tenant-defaults.ts")).href);

const digest = (value, length = 32) => createHash("sha256").update(value).digest("hex").slice(0, length);
const stableId = (prefix, ...parts) => `${prefix}_${digest(parts.join("|"))}`;
const definitionHash = (permissions) =>
  createHash("sha256")
    .update(JSON.stringify([...permissions].sort()))
    .digest("hex");

function rolePermissions(role) {
  if (role.permissions_from_legacy || role.legacy_role) {
    const legacy = role.legacy_role ? ROLE_PERMISSIONS[role.legacy_role] : undefined;
    if (role.permissions_from_legacy && !legacy) throw new Error(`Unknown legacy role ${role.legacy_role}.`);
    if (role.permissions_from_legacy) return [...legacy];
  }
  return [...(role.permissions ?? [])];
}

const permissionIds = new Set(permissionCatalog.permissions.map((permission) => permission.id));
const serviceCompatible = new Set(
  permissionCatalog.permissions
    .filter((permission) => permission.service_account_compatible)
    .map((permission) => permission.id),
);
for (const role of roleCatalog.roles) {
  const permissions = rolePermissions(role);
  if (permissions.some((permission) => !permissionIds.has(permission))) {
    throw new Error(`Role ${role.key} contains an unknown permission.`);
  }
  if (new Set(permissions).size !== permissions.length) {
    throw new Error(`Role ${role.key} contains duplicate permissions.`);
  }
}

const sql = postgres(databaseUrl, {
  max: 1,
  ssl: process.env.DATABASE_SSL === "require" ? "require" : false,
});

async function setTenant(tx, tenantId) {
  await tx`select set_config('app.tenant_id', ${tenantId}, true)`;
}

async function setScope(tx, scope) {
  await setTenant(tx, scope.tenant_id);
  await tx`select set_config('app.organization_id', ${scope.organization_id}, true)`;
  await tx`select set_config('app.environment_id', ${scope.environment_id}, true)`;
}

try {
  const posture =
    await sql`select current_user as role, rolsuper, rolbypassrls from pg_roles where rolname=current_user`;
  if (posture[0]?.role === "insideer_runtime") {
    throw new Error("IAM-B backfill requires deployment owner credentials, never DATABASE_RUNTIME_URL.");
  }

  const migration = await sql`select to_regclass('iam_principals')::text as table_name`;
  if (!migration[0]?.table_name) throw new Error("Migration 042 must be applied before IAM-B backfill.");

  const users = await sql`
    select id,tenant_id,organization_id,environment_id,external_id,email,active,role,source,oidc_issuer,oidc_subject
    from iam_users order by tenant_id,id
  `;
  const accounts = await sql`
    select id,tenant_id,organization_id,environment_id,state,permissions,owner_id
    from api_service_accounts order by tenant_id,id
  `;
  const groups = await sql`select id,tenant_id,organization_id,environment_id from iam_groups order by tenant_id,id`;

  const issues = [];
  for (const user of users) {
    if (user.source === "oidc" && (!user.oidc_issuer || !user.oidc_subject)) {
      issues.push({ userId: user.id, code: "OIDC_EXACT_KEY_MISSING" });
    }
    if (user.source === "scim" && !user.external_id) {
      issues.push({ userId: user.id, code: "SCIM_EXTERNAL_ID_MISSING" });
    }
  }
  for (const account of accounts) {
    const permissions = Array.isArray(account.permissions) ? account.permissions.map(String) : [];
    const rejected = permissions.filter((permission) => !serviceCompatible.has(permission));
    if (rejected.length)
      issues.push({ serviceAccountId: account.id, code: "SERVICE_PERMISSION_INCOMPATIBLE", permissions: rejected });
  }
  if (issues.length) {
    console.error(JSON.stringify({ state: "BLOCKED", issues }, null, 2));
    process.exitCode = 2;
  } else {
    const tenantIds = [
      ...new Set([
        ...users.map((user) => String(user.tenant_id)),
        ...accounts.map((account) => String(account.tenant_id)),
        ...groups.map((group) => String(group.tenant_id)),
      ]),
    ].sort();

    for (const tenantId of tenantIds) {
      await sql.begin(async (tx) => {
        await setTenant(tx, tenantId);

        for (const permission of permissionCatalog.permissions) {
          await tx`
            insert into iam_permissions (
              tenant_id,id,domain,description,privileged,allowed_scope_types,
              audit_required,policy_required,service_account_compatible,catalog_version
            ) values (
              ${tenantId},${permission.id},${permission.domain},${permission.description},${permission.privileged},
              ${tx.json(permission.allowed_scope_types)},${permission.audit_required},${permission.policy_required},
              ${permission.service_account_compatible},${permissionCatalog.catalog_version}
            )
            on conflict (tenant_id,id) do update set
              domain=excluded.domain,description=excluded.description,privileged=excluded.privileged,
              allowed_scope_types=excluded.allowed_scope_types,audit_required=excluded.audit_required,
              policy_required=excluded.policy_required,service_account_compatible=excluded.service_account_compatible,
              catalog_version=excluded.catalog_version,updated_at=now()
          `;
        }

        for (const role of roleCatalog.roles) {
          const permissions = rolePermissions(role);
          const roleId = stableId("rol", tenantId, role.key);
          await tx`
            insert into iam_roles (
              id,tenant_id,role_key,label,kind,state,assignable,compatibility_legacy_role,catalog_version,definition_hash
            ) values (
              ${roleId},${tenantId},${role.key},${role.label},${role.kind},'ACTIVE',${role.assignable},
              ${role.legacy_role ?? null},${roleCatalog.catalog_version},${definitionHash(permissions)}
            )
            on conflict (tenant_id,role_key) do update set
              label=excluded.label,kind=excluded.kind,state='ACTIVE',assignable=excluded.assignable,
              compatibility_legacy_role=excluded.compatibility_legacy_role,catalog_version=excluded.catalog_version,
              definition_hash=excluded.definition_hash,updated_at=now()
          `;
          if (permissions.length) {
            await tx`
              delete from iam_role_permissions
              where tenant_id=${tenantId} and role_id=${roleId} and permission_id not in ${tx(permissions)}
            `;
          } else {
            await tx`delete from iam_role_permissions where tenant_id=${tenantId} and role_id=${roleId}`;
          }
          for (const permission of permissions) {
            await tx`
              insert into iam_role_permissions (tenant_id,role_id,permission_id)
              values (${tenantId},${roleId},${permission}) on conflict do nothing
            `;
          }
        }

        const tenantUsers = users.filter((user) => user.tenant_id === tenantId);
        for (const user of tenantUsers) {
          let principalId = stableId("prn", tenantId, user.id);
          let membershipId = stableId("mem", tenantId, user.id);
          const principalKind = user.source === "local_break_glass" ? "BREAK_GLASS" : "USER";
          const [principal] = await tx`
            insert into iam_principals (id,tenant_id,kind,state,compatibility_user_id)
            values (${principalId},${tenantId},${principalKind},${user.active ? "ACTIVE" : "DISABLED"},${user.id})
            on conflict (tenant_id,compatibility_user_id) do update set
              kind=excluded.kind,state=excluded.state,updated_at=now()
            returning id
          `;
          principalId = String(principal.id);
          const [membership] = await tx`
            insert into iam_memberships (id,tenant_id,principal_id,state)
            values (${membershipId},${tenantId},${principalId},${user.active ? "ACTIVE" : "SUSPENDED"})
            on conflict (tenant_id,principal_id) do update set state=excluded.state,updated_at=now()
            returning id
          `;
          membershipId = String(membership.id);

          const providerKind = user.source === "oidc" ? "OIDC" : user.source === "scim" ? "SCIM" : "LOCAL";
          const providerIdentity =
            user.source === "oidc"
              ? user.oidc_issuer
              : providerKind === "SCIM"
                ? "current-scim-provider"
                : "current-local-provider";
          const providerId = stableId("idp", tenantId, providerKind, providerIdentity);
          await tx`
            insert into iam_identity_providers (
              id,tenant_id,provider_key,kind,ownership,state,issuer,configuration_reference
            ) values (
              ${providerId},${tenantId},${`${providerKind.toLowerCase()}_${digest(providerIdentity, 16)}`},${providerKind},
              ${providerKind === "LOCAL" ? "LOCAL" : "EXTERNAL"},'ACTIVE',${user.source === "oidc" ? user.oidc_issuer : null},
              ${providerKind === "OIDC" ? "environment:OIDC_*" : providerKind === "SCIM" ? "environment:SCIM_TOKENS_JSON" : "environment:LOCAL_AUTH_ACCOUNTS_JSON"}
            ) on conflict (tenant_id,id) do nothing
          `;
          const identityKind =
            user.source === "oidc"
              ? "OIDC"
              : user.source === "scim"
                ? "SCIM"
                : user.source === "local_break_glass"
                  ? "LOCAL_BREAK_GLASS"
                  : "ADMIN";
          const identityExternalId = user.external_id ?? (providerKind === "LOCAL" ? user.id : null);
          const existingIdentity =
            providerKind === "OIDC"
              ? await tx`
                  select id from iam_identities
                  where tenant_id=${tenantId} and provider_id=${providerId} and kind='OIDC'
                    and issuer=${user.oidc_issuer} and subject=${user.oidc_subject}
                  limit 1
                `
              : await tx`
                  select id from iam_identities
                  where tenant_id=${tenantId} and provider_id=${providerId} and external_id=${identityExternalId}
                  limit 1
                `;
          const identityId = existingIdentity[0]?.id ?? stableId("idn", tenantId, providerId, user.id);
          await tx`
            insert into iam_identities (
              id,tenant_id,principal_id,provider_id,kind,ownership,state,issuer,subject,external_id,profile_email
            ) values (
              ${identityId},${tenantId},${principalId},${providerId},${identityKind},
              ${providerKind === "LOCAL" ? "LOCAL" : "EXTERNAL"},${user.active ? "ACTIVE" : "DISABLED"},
              ${user.oidc_issuer},${user.oidc_subject},${identityExternalId},${user.email}
            ) on conflict (tenant_id,id) do update set state=excluded.state,profile_email=excluded.profile_email,updated_at=now()
          `;
          await tx`
            update iam_identities set state='TOMBSTONED',tombstoned_at=now(),updated_at=now()
            where tenant_id=${tenantId} and principal_id=${principalId} and id<>${identityId} and state<>'TOMBSTONED'
          `;

          const environments = new Map();
          environments.set(user.environment_id, {
            organizationId: user.organization_id,
            environmentId: user.environment_id,
          });
          for (const environment of CONTROL_PLANE_ENVIRONMENTS) {
            if (environment.tenantId === tenantId && environment.organizationId === user.organization_id) {
              environments.set(environment.id, {
                organizationId: environment.organizationId,
                environmentId: environment.id,
              });
            }
          }
          await tx`delete from iam_membership_scopes where tenant_id=${tenantId} and membership_id=${membershipId}`;
          await tx`
            delete from iam_role_assignments
            where tenant_id=${tenantId} and principal_id=${principalId}
              and reason='IAM-B exact legacy authority backfill'
          `;
          await tx`
            insert into iam_membership_scopes (id,tenant_id,membership_id,scope_type,organization_id)
            values (${stableId("msc", membershipId, "ORGANIZATION", user.organization_id)},${tenantId},${membershipId},'ORGANIZATION',${user.organization_id})
            on conflict do nothing
          `;

          let roleKey;
          if (principalKind === "BREAK_GLASS") {
            roleKey = `break_glass_${digest(`${tenantId}|${user.id}`, 16)}`;
            const permissions = [...ROLE_PERMISSIONS[user.role]];
            const roleId = stableId("rol", tenantId, roleKey);
            await tx`
              insert into iam_roles (
                id,tenant_id,role_key,label,kind,state,assignable,compatibility_legacy_role,catalog_version,definition_hash
              ) values (
                ${roleId},${tenantId},${roleKey},'Break Glass Compatibility','BUILT_IN','ACTIVE',false,
                ${user.role},${roleCatalog.catalog_version},${definitionHash(permissions)}
              ) on conflict (tenant_id,role_key) do nothing
            `;
            for (const permission of permissions) {
              await tx`
                insert into iam_role_permissions (tenant_id,role_id,permission_id)
                values (${tenantId},${roleId},${permission}) on conflict do nothing
              `;
            }
          } else {
            roleKey = user.role === "employee" ? "employee_self_service" : `${user.role}_legacy`;
          }
          const roleId = stableId("rol", tenantId, roleKey);
          for (const environment of environments.values()) {
            await tx`
              insert into iam_membership_scopes (
                id,tenant_id,membership_id,scope_type,organization_id,environment_id
              ) values (
                ${stableId("msc", membershipId, "ENVIRONMENT", environment.environmentId)},${tenantId},${membershipId},
                'ENVIRONMENT',${environment.organizationId},${environment.environmentId}
              ) on conflict do nothing
            `;
            await tx`
              insert into iam_role_assignments (
                id,tenant_id,subject_type,principal_id,role_id,scope_type,organization_id,environment_id,
                assignment_type,reason,starts_at
              ) values (
                ${stableId("asn", principalId, roleId, environment.environmentId)},${tenantId},'PRINCIPAL',${principalId},${roleId},
                'ENVIRONMENT',${environment.organizationId},${environment.environmentId},'ACTIVE','IAM-B exact legacy authority backfill','epoch'
              ) on conflict (id) do nothing
            `;
          }
        }

        for (const account of accounts.filter((candidate) => candidate.tenant_id === tenantId)) {
          let principalId = stableId("prn", tenantId, "service", account.id);
          let membershipId = stableId("mem", tenantId, "service", account.id);
          const roleKey = `service_${digest(`${tenantId}|${account.id}`, 16)}`;
          const roleId = stableId("rol", tenantId, roleKey);
          const permissions = Array.isArray(account.permissions) ? account.permissions.map(String) : [];
          await setScope(tx, account);
          const [principal] = await tx`
            insert into iam_principals (id,tenant_id,kind,state,service_account_id)
            values (${principalId},${tenantId},'SERVICE',${account.state === "active" ? "ACTIVE" : "DISABLED"},${account.id})
            on conflict (tenant_id,service_account_id) do update set state=excluded.state,updated_at=now()
            returning id
          `;
          principalId = String(principal.id);
          const [membership] = await tx`
            insert into iam_memberships (id,tenant_id,principal_id,state)
            values (${membershipId},${tenantId},${principalId},${account.state === "active" ? "ACTIVE" : "SUSPENDED"})
            on conflict (tenant_id,principal_id) do update set state=excluded.state,updated_at=now()
            returning id
          `;
          membershipId = String(membership.id);
          await tx`
            insert into iam_roles (id,tenant_id,role_key,label,kind,state,assignable,catalog_version,definition_hash)
            values (${roleId},${tenantId},${roleKey},'Service Account Compatibility','CUSTOM','ACTIVE',false,${roleCatalog.catalog_version},${definitionHash(permissions)})
            on conflict (tenant_id,role_key) do update set
              state='ACTIVE',definition_hash=excluded.definition_hash,updated_at=now()
          `;
          if (permissions.length) {
            await tx`
              delete from iam_role_permissions
              where tenant_id=${tenantId} and role_id=${roleId} and permission_id not in ${tx(permissions)}
            `;
          } else {
            await tx`delete from iam_role_permissions where tenant_id=${tenantId} and role_id=${roleId}`;
          }
          for (const permission of permissions) {
            await tx`
              insert into iam_role_permissions (tenant_id,role_id,permission_id)
              values (${tenantId},${roleId},${permission}) on conflict do nothing
            `;
          }
          await tx`delete from iam_membership_scopes where tenant_id=${tenantId} and membership_id=${membershipId}`;
          await tx`
            delete from iam_role_assignments
            where tenant_id=${tenantId} and principal_id=${principalId}
              and reason='IAM-B service-account compatibility backfill'
          `;
          await tx`
            insert into iam_membership_scopes (id,tenant_id,membership_id,scope_type,organization_id,environment_id)
            values (${stableId("msc", membershipId, "ENVIRONMENT", account.environment_id)},${tenantId},${membershipId},'ENVIRONMENT',${account.organization_id},${account.environment_id})
            on conflict do nothing
          `;
          await tx`
            insert into iam_role_assignments (
              id,tenant_id,subject_type,principal_id,role_id,scope_type,organization_id,environment_id,assignment_type,reason,starts_at
            ) values (
              ${stableId("asn", principalId, roleId, account.environment_id)},${tenantId},'PRINCIPAL',${principalId},${roleId},
              'ENVIRONMENT',${account.organization_id},${account.environment_id},'ACTIVE','IAM-B service-account compatibility backfill','epoch'
            ) on conflict (id) do nothing
          `;
          await tx`update api_service_accounts set principal_id=${principalId} where id=${account.id}`;
        }

        const scimProvider = await tx`
          select id from iam_identity_providers where tenant_id=${tenantId} and kind='SCIM' order by id limit 1
        `;
        if (scimProvider[0]) {
          for (const group of groups.filter((candidate) => candidate.tenant_id === tenantId)) {
            await setScope(tx, group);
            await tx`
              update iam_groups set source='SCIM',ownership='EXTERNAL',provider_id=${scimProvider[0].id}
              where id=${group.id} and ownership<>'EXTERNAL'
            `;
          }
        }
      });
    }

    const sessions = await sql`
      select s.id,s.tenant_id,s.organization_id,s.environment_id,p.id as principal_id,m.id as membership_id,m.authority_revision
      from auth_sessions s
      join iam_principals p on p.tenant_id=s.tenant_id and p.compatibility_user_id=s.user_id
      join iam_memberships m on m.tenant_id=p.tenant_id and m.principal_id=p.id
      where s.revoked_at is null
    `;
    for (const session of sessions) {
      await sql.begin(async (tx) => {
        await setScope(tx, session);
        await tx`
          update auth_sessions set
            principal_id=${session.principal_id},membership_id=${session.membership_id},
            target_authority_revision=${session.authority_revision},target_authority_stale_at=null,
            target_authority_stale_reason=null
          where id=${session.id}
        `;
      });
    }

    console.log(
      JSON.stringify(
        {
          state: "SHADOW_BACKFILLED",
          tenants: tenantIds.length,
          users: users.length,
          serviceAccounts: accounts.length,
          groups: groups.length,
          activeSessionsBound: sessions.length,
          permissionsPerTenant: permissionCatalog.permissions.length,
          roleDefinitionsPerTenant: roleCatalog.roles.length,
          issues: [],
        },
        null,
        2,
      ),
    );
  }
} finally {
  await sql.end();
}
