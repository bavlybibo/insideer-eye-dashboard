import "server-only";

import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import type {
  AuthorizationComparison,
  AuthorizationDecision,
  AuthorizationPrincipalReference,
  TargetAuthorizationFacts,
} from "@/types/iam-authorization";
import type { Permission } from "@/types/auth";
import type { EntityScope } from "@/types/tenancy";

type PrincipalRow = {
  id: string;
  kind: AuthorizationPrincipalReference["kind"];
  state: "ACTIVE" | "DISABLED" | "TOMBSTONED";
};

type MembershipRow = {
  id: string;
  state: "ACTIVE" | "SUSPENDED" | "REVOKED";
  authority_revision: number | string;
};

type PermissionRow = {
  privileged: boolean;
  policy_required: boolean;
  service_account_compatible: boolean;
  catalog_version: string;
};

type AssignmentFacts = {
  has_assignment: boolean;
  has_current_assignment: boolean;
  permission_granted: boolean;
};

type EffectivePermissionRow = {
  permission_id: Permission;
};

export async function loadTargetAuthorizationFacts(
  scope: EntityScope,
  reference: AuthorizationPrincipalReference,
  permission: Permission,
): Promise<TargetAuthorizationFacts> {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const principalRows = reference.compatibilityUserId
      ? await tx<PrincipalRow[]>`
          select id,kind,state from iam_principals
          where tenant_id=${scope.tenantId} and compatibility_user_id=${reference.compatibilityUserId}
          limit 1
        `
      : reference.serviceAccountId
        ? await tx<PrincipalRow[]>`
            select id,kind,state from iam_principals
            where tenant_id=${scope.tenantId} and service_account_id=${reference.serviceAccountId}
            limit 1
          `
        : reference.expectedPrincipalId
          ? await tx<PrincipalRow[]>`
              select id,kind,state from iam_principals
              where tenant_id=${scope.tenantId} and id=${reference.expectedPrincipalId}
              limit 1
            `
          : [];
    const principal = principalRows[0] ?? null;
    if (!principal) {
      return {
        principal: null,
        membership: null,
        scopeAllowed: false,
        permission: null,
        assignments: { has_assignment: false, has_current_assignment: false, permission_granted: false },
      };
    }

    const membershipRows = await tx<MembershipRow[]>`
      select id,state,authority_revision from iam_memberships
      where tenant_id=${scope.tenantId} and principal_id=${principal.id}
      limit 1
    `;
    const membershipRow = membershipRows[0] ?? null;
    const membership = membershipRow
      ? { ...membershipRow, authority_revision: Number(membershipRow.authority_revision) }
      : null;
    const scopeRows = membership
      ? await tx<{ allowed: boolean }[]>`
          select exists(
            select 1 from iam_membership_scopes
            where tenant_id=${scope.tenantId} and membership_id=${membership.id}
              and scope_type='ENVIRONMENT' and organization_id=${scope.organizationId}
              and environment_id=${scope.environmentId}
          ) as allowed
        `
      : [];
    const permissionRows = await tx<PermissionRow[]>`
      select privileged,policy_required,service_account_compatible,catalog_version
      from iam_permissions where tenant_id=${scope.tenantId} and id=${permission} limit 1
    `;

    const assignmentRows = await tx<AssignmentFacts[]>`
      with applicable as (
        select a.id,a.starts_at,a.expires_at,r.state as role_state
        from iam_role_assignments a
        join iam_roles r on r.tenant_id=a.tenant_id and r.id=a.role_id
        where a.tenant_id=${scope.tenantId}
          and (
            (a.subject_type='PRINCIPAL' and a.principal_id=${principal.id})
            or (
              a.subject_type='GROUP' and ${principal.kind}='USER'
              and exists (
                select 1 from iam_group_memberships gm
                join iam_groups g on g.id=gm.group_id and g.tenant_id=gm.tenant_id
                where gm.tenant_id=a.tenant_id and gm.group_id=a.group_id
                  and gm.user_id=(select compatibility_user_id from iam_principals where id=${principal.id})
                  and g.state='ACTIVE'
              )
            )
          )
          and (
            a.scope_type='TENANT'
            or (a.scope_type='ORGANIZATION' and a.organization_id=${scope.organizationId})
            or (a.scope_type='ENVIRONMENT' and a.organization_id=${scope.organizationId} and a.environment_id=${scope.environmentId})
          )
      ), current_assignments as (
        select id from applicable
        where role_state='ACTIVE' and starts_at<=now() and (expires_at is null or expires_at>now())
      )
      select
        exists(select 1 from applicable) as has_assignment,
        exists(select 1 from current_assignments) as has_current_assignment,
        exists(
          select 1 from current_assignments ca
          join iam_role_assignments a on a.id=ca.id
          join iam_role_permissions rp on rp.tenant_id=a.tenant_id and rp.role_id=a.role_id
          where rp.permission_id=${permission}
        ) as permission_granted
    `;

    return {
      principal,
      membership,
      scopeAllowed: Boolean(scopeRows[0]?.allowed),
      permission: permissionRows[0] ?? null,
      assignments: assignmentRows[0] ?? {
        has_assignment: false,
        has_current_assignment: false,
        permission_granted: false,
      },
    };
  });
}

export async function listTargetEffectivePermissions(
  scope: EntityScope,
  reference: AuthorizationPrincipalReference,
): Promise<Permission[]> {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const principalRows = reference.compatibilityUserId
      ? await tx<(PrincipalRow & { compatibility_user_id: string | null })[]>`
          select id,kind,state,compatibility_user_id from iam_principals
          where tenant_id=${scope.tenantId} and compatibility_user_id=${reference.compatibilityUserId}
          limit 1
        `
      : reference.expectedPrincipalId
        ? await tx<(PrincipalRow & { compatibility_user_id: string | null })[]>`
            select id,kind,state,compatibility_user_id from iam_principals
            where tenant_id=${scope.tenantId} and id=${reference.expectedPrincipalId}
            limit 1
          `
        : [];
    const principal = principalRows[0];
    if (!principal || principal.kind !== reference.kind || principal.state !== "ACTIVE") return [];
    if (reference.expectedPrincipalId && reference.expectedPrincipalId !== principal.id) return [];

    const membershipRows = await tx<MembershipRow[]>`
      select id,state,authority_revision from iam_memberships
      where tenant_id=${scope.tenantId} and principal_id=${principal.id}
      limit 1
    `;
    const membership = membershipRows[0];
    if (!membership || membership.state !== "ACTIVE") return [];
    const authorityRevision = Number(membership.authority_revision);
    if (reference.expectedMembershipId && reference.expectedMembershipId !== membership.id) return [];
    if (
      reference.expectedAuthorityRevision !== undefined &&
      reference.expectedAuthorityRevision !== authorityRevision
    ) return [];

    const scopeRows = await tx<{ allowed: boolean }[]>`
      select exists(
        select 1 from iam_membership_scopes
        where tenant_id=${scope.tenantId} and membership_id=${membership.id}
          and scope_type='ENVIRONMENT' and organization_id=${scope.organizationId}
          and environment_id=${scope.environmentId}
      ) as allowed
    `;
    if (!scopeRows[0]?.allowed) return [];

    const permissions = await tx<EffectivePermissionRow[]>`
      select distinct rp.permission_id
      from iam_role_assignments a
      join iam_roles r on r.tenant_id=a.tenant_id and r.id=a.role_id and r.state='ACTIVE'
      join iam_role_permissions rp on rp.tenant_id=a.tenant_id and rp.role_id=a.role_id
      join iam_permissions p on p.tenant_id=rp.tenant_id and p.id=rp.permission_id
      where a.tenant_id=${scope.tenantId}
        and a.starts_at<=now() and (a.expires_at is null or a.expires_at>now())
        and (
          (a.subject_type='PRINCIPAL' and a.principal_id=${principal.id})
          or (
            a.subject_type='GROUP' and ${principal.kind}='USER'
            and exists (
              select 1 from iam_group_memberships gm
              join iam_groups g on g.id=gm.group_id and g.tenant_id=gm.tenant_id
              where gm.tenant_id=a.tenant_id and gm.group_id=a.group_id
                and gm.user_id=${principal.compatibility_user_id}
                and g.state='ACTIVE'
            )
          )
        )
        and (
          a.scope_type='TENANT'
          or (a.scope_type='ORGANIZATION' and a.organization_id=${scope.organizationId})
          or (a.scope_type='ENVIRONMENT' and a.organization_id=${scope.organizationId} and a.environment_id=${scope.environmentId})
        )
      order by rp.permission_id
    `;
    return permissions.map((row) => row.permission_id);
  });
}

export async function findTargetSessionBinding(scope: EntityScope, compatibilityUserId: string) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<{ principal_id: string; membership_id: string; authority_revision: number | string }[]>`
      select p.id as principal_id,m.id as membership_id,m.authority_revision
      from iam_principals p
      join iam_memberships m on m.tenant_id=p.tenant_id and m.principal_id=p.id
      where p.tenant_id=${scope.tenantId} and p.compatibility_user_id=${compatibilityUserId}
        and p.state='ACTIVE' and m.state='ACTIVE'
      limit 1
    `;
    const row = rows[0];
    return row ? { ...row, authority_revision: Number(row.authority_revision) } : null;
  });
}

export async function recordAuthorizationDecision(
  decision: AuthorizationDecision,
  comparison: AuthorizationComparison,
  scopeHash: string,
  correlationId: string,
) {
  const sql = getPostgresClient();
  return withRlsScope(sql, decision.scope, async (tx) => {
    await tx`
      insert into iam_authorization_decisions (
        id,tenant_id,organization_id,environment_id,principal_id,principal_kind,permission_id,
        legacy_effect,target_effect,reason_code,scope_hash,authority_revision,catalog_version,
        correlation_id,operation_kind,authentication_context_summary,occurred_at
      ) values (
        ${decision.decisionId},${decision.scope.tenantId},${decision.scope.organizationId},${decision.scope.environmentId},
        ${decision.principalId ?? null},${decision.principalKind},${decision.permission},${comparison.legacyEffect},
        ${decision.effect},${decision.reasonCode},${scopeHash},${decision.authorityRevision ?? null},
        ${decision.catalogVersion},${correlationId},${comparison.operationKind},
        ${tx.json(decision.authenticationContext)},now()
      ) on conflict (id) do nothing
    `;
  });
}
