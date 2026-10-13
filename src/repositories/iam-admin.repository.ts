import "server-only";

import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import type { EntityScope } from "@/types/tenancy";

type Row = Record<string, unknown>;

export async function loadIamAdminRows(scope: EntityScope) {
  const sql = getPostgresClient();
  const data = await withRlsScope(sql, scope, async (tx) => {
    const principalRows = await tx<Row[]>`
      select p.id,p.kind,p.state,p.compatibility_user_id,p.authority_revision,
             u.user_name,u.email,u.display_name,u.source,u.last_login_at,
             m.id as membership_id,m.state as membership_state,m.authority_revision as membership_revision
      from iam_principals p
      left join iam_users u on u.tenant_id=p.tenant_id and u.id=p.compatibility_user_id
      left join iam_memberships m on m.tenant_id=p.tenant_id and m.principal_id=p.id
      where p.kind in ('USER','BREAK_GLASS')
      order by coalesce(u.display_name,p.id),p.id
    `;
    const identityRows = await tx<Row[]>`
      select i.id,i.principal_id,i.kind,i.ownership,i.state,i.provider_id,
             i.issuer,i.subject,i.external_id,i.profile_email,ip.provider_key
      from iam_identities i
      join iam_identity_providers ip on ip.tenant_id=i.tenant_id and ip.id=i.provider_id
      order by i.created_at
    `;
    const scopeRows = await tx<Row[]>`
      select id,membership_id,scope_type,organization_id,environment_id
      from iam_membership_scopes order by organization_id,environment_id nulls first
    `;
    const permissionRows = await tx<Row[]>`
      select id,domain,description,privileged,allowed_scope_types,audit_required,
             policy_required,service_account_compatible,catalog_version
      from iam_permissions order by domain,id
    `;
    const roleRows = await tx<Row[]>`
      select id,role_key,label,kind,state,assignable,compatibility_legacy_role,catalog_version
      from iam_roles order by kind,role_key
    `;
    const rolePermissionRows = await tx<Row[]>`
      select role_id,permission_id from iam_role_permissions order by role_id,permission_id
    `;
    const groupRows = await tx<Row[]>`
      select g.id,g.display_name,g.source,g.ownership,g.state,g.provider_id,g.external_id,
             g.authority_revision,g.version,g.updated_at,ip.provider_key
      from iam_groups g
      left join iam_identity_providers ip on ip.tenant_id=g.tenant_id and ip.id=g.provider_id
      order by g.display_name
    `;
    const groupMembershipRows = await tx<Row[]>`
      select gm.group_id,gm.user_id,u.display_name,p.id as principal_id
      from iam_group_memberships gm
      join iam_users u on u.tenant_id=gm.tenant_id and u.id=gm.user_id
      left join iam_principals p on p.tenant_id=gm.tenant_id and p.compatibility_user_id=gm.user_id
      order by gm.group_id,u.display_name
    `;
    const assignmentRows = await tx<Row[]>`
      select a.id,a.subject_type,a.principal_id,a.group_id,a.role_id,a.scope_type,
             a.organization_id,a.environment_id,a.created_by_principal_id,a.reason,
             a.starts_at,a.expires_at,a.version,
             r.role_key,r.label as role_label,r.kind as role_kind,r.assignable,r.compatibility_legacy_role,
             coalesce(subject_user.display_name,subject_group.display_name,a.principal_id,a.group_id) as subject_label,
             coalesce(actor_user.display_name,a.created_by_principal_id) as actor_label
      from iam_role_assignments a
      join iam_roles r on r.tenant_id=a.tenant_id and r.id=a.role_id
      left join iam_principals subject_principal on subject_principal.tenant_id=a.tenant_id and subject_principal.id=a.principal_id
      left join iam_users subject_user on subject_user.tenant_id=subject_principal.tenant_id and subject_user.id=subject_principal.compatibility_user_id
      left join iam_groups subject_group on subject_group.tenant_id=a.tenant_id and subject_group.id=a.group_id
      left join iam_principals actor_principal on actor_principal.tenant_id=a.tenant_id and actor_principal.id=a.created_by_principal_id
      left join iam_users actor_user on actor_user.tenant_id=actor_principal.tenant_id and actor_user.id=actor_principal.compatibility_user_id
      order by a.updated_at desc,a.id
    `;
    const sessionRows = await tx<Row[]>`
      select s.id,s.user_id,s.principal_id,s.tenant_id,s.organization_id,s.environment_id,
             s.created_at,s.last_seen_at,s.expires_at,s.revoked_at,s.revoked_by,s.revocation_reason,
             s.target_authority_revision,s.target_authority_stale_at,s.target_authority_stale_reason,
             coalesce(u.display_name,s.user_id) as user_name,
             coalesce(m.authority_revision,p.authority_revision) as current_authority_revision,
             coalesce(s.record->>'authenticationMethod','unknown') as authentication_method,
             coalesce((s.record->>'mfaAuthenticated')::boolean,false) as mfa_authenticated,
             s.record->>'stepUpPurpose' as step_up_purpose,
             p.kind as principal_kind
      from auth_sessions s
      left join iam_users u on u.tenant_id=s.tenant_id and u.id=s.user_id
      left join iam_principals p on p.tenant_id=s.tenant_id and p.id=s.principal_id
      left join iam_memberships m on m.tenant_id=s.tenant_id and m.id=s.membership_id
      order by s.last_seen_at desc nulls last,s.created_at desc
      limit 500
    `;
    const providerRows = await tx<Row[]>`
      select ip.id,ip.provider_key,ip.kind,ip.ownership,ip.state,ip.issuer,
             ip.configuration_reference,ip.updated_at,
             count(distinct i.id)::int as identity_count,
             count(distinct g.id)::int as mapped_group_count
      from iam_identity_providers ip
      left join iam_identities i on i.tenant_id=ip.tenant_id and i.provider_id=ip.id
      left join iam_groups g on g.tenant_id=ip.tenant_id and g.provider_id=ip.id
      group by ip.id,ip.provider_key,ip.kind,ip.ownership,ip.state,ip.issuer,
               ip.configuration_reference,ip.updated_at
      order by ip.kind,ip.provider_key
    `;
    const serviceRows = await tx<Row[]>`
      select a.id,a.principal_id,a.name,a.description,a.state,a.permissions,a.owner_id,
             a.last_used_at,a.updated_at,c.key_id,c.secret_prefix,c.issued_at,c.expires_at,
             c.last_used_at as credential_last_used_at
      from api_service_accounts a
      left join lateral (
        select key_id,secret_prefix,issued_at,expires_at,last_used_at
        from api_service_account_credentials
        where service_account_id=a.id and revoked_at is null and expires_at>now()
        order by issued_at desc limit 1
      ) c on true
      order by a.name
    `;
    const decisionRows = await tx<Row[]>`
      select id,principal_id,permission_id,legacy_effect,target_effect,reason_code,
             authority_revision,correlation_id,authentication_context_summary,occurred_at,
             organization_id,environment_id
      from iam_authorization_decisions order by occurred_at desc limit 250
    `;
    const auditRows = await tx<Row[]>`
      select id,event_type,actor_id,occurred_at,outcome,organization_id,environment_id,
             record->>'targetId' as target_id,record->>'correlationId' as correlation_id,
             record->'details'->>'reason' as reason
      from security_audit_events
      where event_type like 'auth.%' or event_type like 'service_account.%'
         or event_type like 'iam.%' or event_type like 'scim.%'
      order by occurred_at desc limit 250
    `;
    return {
      principalRows,
      identityRows,
      scopeRows,
      permissionRows,
      roleRows,
      rolePermissionRows,
      groupRows,
      groupMembershipRows,
      assignmentRows,
      sessionRows,
      providerRows,
      serviceRows,
      decisionRows,
      auditRows,
    };
  });
  return data;
}
