import "server-only";

import { projectIamAdminExternalSurfaces } from "@/services/iam/iam-admin-external-projection";
import type { loadIamAdminRows } from "@/repositories/iam-admin.repository";
import { iamAuthorizationMode } from "@/services/iam/authorization.service";
import type {
  IamAdminAssignment,
  IamAdminAuditEvent,
  IamAdminGroup,
  IamAdminIdentity,
  IamAdminPermission,
  IamAdminPrincipal,
  IamAdminProvider,
  IamAdminRole,
  IamAdminServiceAccount,
  IamAdminSession,
  IamAdminSnapshot,
} from "@/types/iam-admin";
import type { EntityScope } from "@/types/tenancy";

type IamAdminRows = Awaited<ReturnType<typeof loadIamAdminRows>>;

function text(value: unknown) {
  return value === null || value === undefined ? undefined : String(value);
}

function number(value: unknown, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function instant(value: unknown) {
  if (value === null || value === undefined) return undefined;
  return new Date(String(value)).toISOString();
}

function stringArray(value: unknown) {
  return Array.isArray(value) ? value.map(String) : [];
}

function assignmentState(startsAt: string, expiresAt?: string): IamAdminAssignment["state"] {
  const now = Date.now();
  if (new Date(startsAt).getTime() > now) return "SCHEDULED";
  if (expiresAt && new Date(expiresAt).getTime() <= now) return "EXPIRED";
  return "ACTIVE";
}

export function appliesToScope(assignment: IamAdminAssignment, scope: EntityScope) {
  if (assignment.state !== "ACTIVE") return false;
  if (assignment.scopeType === "TENANT") return true;
  if (assignment.organizationId !== scope.organizationId) return false;
  return assignment.scopeType === "ORGANIZATION" || assignment.environmentId === scope.environmentId;
}

function modeTruth(): IamAdminSnapshot["mode"] {
  const mode = iamAuthorizationMode();
  if (mode === "TARGET") {
    return {
      mode,
      targetModel: "READY",
      compatibilityVeto: "ACTIVE",
      targetAuthorityEnforcing: true,
      targetMutationsEffective: true,
      statement: "Target authorization is enforcing. Legacy denial remains a compatibility veto during this window.",
    };
  }
  if (mode === "SHADOW") {
    return {
      mode,
      targetModel: "READY",
      compatibilityVeto: "NOT_APPLICABLE",
      targetAuthorityEnforcing: false,
      targetMutationsEffective: false,
      statement: "Target authorization is evaluated for comparison, but it is not enforcing in this environment.",
    };
  }
  return {
    mode,
    targetModel: "READY",
    compatibilityVeto: "NOT_APPLICABLE",
    targetAuthorityEnforcing: false,
    targetMutationsEffective: false,
    statement: "Target authorization is not enforcing in this environment. Target-model changes are preview only.",
  };
}

export function buildIamAdminSnapshot(data: IamAdminRows, scope: EntityScope): IamAdminSnapshot {
  const permissions = data.permissionRows.map<IamAdminPermission>((row) => ({
    id: String(row.id),
    domain: String(row.domain),
    description: String(row.description),
    privileged: Boolean(row.privileged),
    allowedScopeTypes: stringArray(row.allowed_scope_types),
    auditRequired: Boolean(row.audit_required),
    policyRequired: Boolean(row.policy_required),
    serviceAccountCompatible: Boolean(row.service_account_compatible),
    catalogVersion: String(row.catalog_version),
  }));
  const permissionById = new Map(permissions.map((permission) => [permission.id, permission]));
  const permissionIdsByRole = new Map<string, string[]>();
  for (const row of data.rolePermissionRows) {
    const roleId = String(row.role_id);
    permissionIdsByRole.set(roleId, [...(permissionIdsByRole.get(roleId) ?? []), String(row.permission_id)]);
  }

  const assignments = data.assignmentRows.map<IamAdminAssignment>((row) => {
    const startsAt = instant(row.starts_at) ?? new Date(0).toISOString();
    const expiresAt = instant(row.expires_at);
    const rolePermissions = (permissionIdsByRole.get(String(row.role_id)) ?? []).map((id) => permissionById.get(id)).filter((permission): permission is IamAdminPermission => Boolean(permission));
    return {
      id: String(row.id),
      subjectType: String(row.subject_type) as IamAdminAssignment["subjectType"],
      subjectId: String(row.principal_id ?? row.group_id),
      subjectLabel: String(row.subject_label),
      roleId: String(row.role_id),
      roleKey: String(row.role_key),
      roleLabel: String(row.role_label),
      roleKind: String(row.role_kind) as IamAdminAssignment["roleKind"],
      roleAssignable: Boolean(row.assignable),
      ...(text(row.compatibility_legacy_role) ? { compatibilityLegacyRole: text(row.compatibility_legacy_role) } : {}),
      scopeType: String(row.scope_type) as IamAdminAssignment["scopeType"],
      ...(text(row.organization_id) ? { organizationId: text(row.organization_id) } : {}),
      ...(text(row.environment_id) ? { environmentId: text(row.environment_id) } : {}),
      ...(text(row.created_by_principal_id) ? { createdByPrincipalId: text(row.created_by_principal_id) } : {}),
      ...(text(row.actor_label) ? { createdByLabel: text(row.actor_label) } : {}),
      reason: String(row.reason),
      startsAt,
      ...(expiresAt ? { expiresAt } : {}),
      version: number(row.version, 1),
      state: assignmentState(startsAt, expiresAt),
      permissionCount: rolePermissions.length,
      privilegedPermissionCount: rolePermissions.filter((permission) => permission.privileged).length,
    };
  });

  const roles = data.roleRows.map<IamAdminRole>((row) => {
    const rolePermissions = (permissionIdsByRole.get(String(row.id)) ?? []).map((id) => permissionById.get(id)).filter((permission): permission is IamAdminPermission => Boolean(permission));
    return {
      id: String(row.id),
      key: String(row.role_key),
      label: String(row.label),
      kind: String(row.kind) as IamAdminRole["kind"],
      state: String(row.state) as IamAdminRole["state"],
      assignable: Boolean(row.assignable),
      ...(text(row.compatibility_legacy_role) ? { compatibilityLegacyRole: text(row.compatibility_legacy_role) } : {}),
      catalogVersion: String(row.catalog_version),
      permissions: rolePermissions,
      assigneeCount: assignments.filter((assignment) => assignment.roleId === String(row.id) && assignment.state === "ACTIVE").length,
      privilegedPermissionCount: rolePermissions.filter((permission) => permission.privileged).length,
    };
  });
  const roleById = new Map(roles.map((role) => [role.id, role]));

  const identitiesByPrincipal = new Map<string, IamAdminIdentity[]>();
  for (const row of data.identityRows) {
    const principalId = String(row.principal_id);
    const identity: IamAdminIdentity = {
      id: String(row.id),
      kind: String(row.kind) as IamAdminIdentity["kind"],
      ownership: String(row.ownership) as IamAdminIdentity["ownership"],
      state: String(row.state) as IamAdminIdentity["state"],
      providerId: String(row.provider_id),
      providerName: String(row.provider_key),
      ...(text(row.issuer) ? { issuer: text(row.issuer) } : {}),
      ...(text(row.subject) ? { subject: text(row.subject) } : {}),
      ...(text(row.external_id) ? { externalId: text(row.external_id) } : {}),
      ...(text(row.profile_email) ? { profileEmail: text(row.profile_email) } : {}),
    };
    identitiesByPrincipal.set(principalId, [...(identitiesByPrincipal.get(principalId) ?? []), identity]);
  }

  const scopesByMembership = new Map<string, IamAdminPrincipal["scopes"]>();
  for (const row of data.scopeRows) {
    const membershipId = String(row.membership_id);
    const item = {
      id: String(row.id),
      type: String(row.scope_type) as "ORGANIZATION" | "ENVIRONMENT",
      organizationId: String(row.organization_id),
      ...(text(row.environment_id) ? { environmentId: text(row.environment_id) } : {}),
    };
    scopesByMembership.set(membershipId, [...(scopesByMembership.get(membershipId) ?? []), item]);
  }

  const groupIdsByUser = new Map<string, string[]>();
  for (const row of data.groupMembershipRows) {
    const userId = String(row.user_id);
    groupIdsByUser.set(userId, [...(groupIdsByUser.get(userId) ?? []), String(row.group_id)]);
  }

  const now = Date.now();
  const sessions = data.sessionRows.map<IamAdminSession>((row) => {
    const expiresAt = instant(row.expires_at) ?? new Date(0).toISOString();
    const revokedAt = instant(row.revoked_at);
    const staleAt = instant(row.target_authority_stale_at);
    const bound = row.target_authority_revision === null ? undefined : number(row.target_authority_revision);
    const current = row.current_authority_revision === null ? undefined : number(row.current_authority_revision);
    const stale = Boolean(staleAt) || (bound !== undefined && current !== undefined && bound !== current);
    const state: IamAdminSession["state"] = revokedAt ? "REVOKED" : new Date(expiresAt).getTime() <= now ? "EXPIRED" : stale ? "STALE" : "CURRENT";
    const method = String(row.authentication_method);
    return {
      id: String(row.id),
      ...(text(row.principal_id) ? { principalId: text(row.principal_id) } : {}),
      userId: String(row.user_id),
      userName: String(row.user_name),
      authenticationMethod: (["oidc", "break_glass", "local"].includes(method) ? method : "unknown") as IamAdminSession["authenticationMethod"],
      mfaAuthenticated: Boolean(row.mfa_authenticated),
      createdAt: instant(row.created_at) ?? new Date(0).toISOString(),
      lastSeenAt: instant(row.last_seen_at) ?? instant(row.created_at) ?? new Date(0).toISOString(),
      expiresAt,
      scope: {
        tenantId: String(row.tenant_id),
        organizationId: String(row.organization_id),
        environmentId: String(row.environment_id),
      },
      ...(bound !== undefined ? { boundAuthorityRevision: bound } : {}),
      ...(current !== undefined ? { currentAuthorityRevision: current } : {}),
      ...(staleAt ? { staleAt } : {}),
      ...(text(row.target_authority_stale_reason) ? { staleReason: text(row.target_authority_stale_reason) } : {}),
      ...(revokedAt ? { revokedAt } : {}),
      ...(text(row.revoked_by) ? { revokedBy: text(row.revoked_by) } : {}),
      ...(text(row.revocation_reason) ? { revocationReason: text(row.revocation_reason) } : {}),
      state,
      breakGlass: String(row.principal_kind) === "BREAK_GLASS" || method === "break_glass",
      ...(text(row.step_up_purpose) ? { stepUpPurpose: text(row.step_up_purpose) } : {}),
    };
  });

  const principals = data.principalRows.map<IamAdminPrincipal>((row) => {
    const id = String(row.id);
    const userId = text(row.compatibility_user_id);
    const groupIds = userId ? (groupIdsByUser.get(userId) ?? []) : [];
    const principalAssignments = assignments.filter((assignment) => (assignment.subjectType === "PRINCIPAL" && assignment.subjectId === id) || (assignment.subjectType === "GROUP" && groupIds.includes(assignment.subjectId)));
    const effectiveAssignments = principalAssignments.filter((assignment) => appliesToScope(assignment, scope));
    const rolePaths = effectiveAssignments
      .map((assignment) => ({
        id: assignment.roleId,
        key: assignment.roleKey,
        label: assignment.roleLabel,
        source: assignment.subjectType === "PRINCIPAL" ? ("DIRECT" as const) : ("GROUP" as const),
        ...(assignment.subjectType === "GROUP" ? { sourceLabel: assignment.subjectLabel } : {}),
      }))
      .filter((item, index, all) => all.findIndex((candidate) => candidate.id === item.id && candidate.source === item.source && candidate.sourceLabel === item.sourceLabel) === index);
    const effectivePermissions = [...new Set(effectiveAssignments.flatMap((assignment) => roleById.get(assignment.roleId)?.permissions.map((permission) => permission.id) ?? []))]
      .map((id) => permissionById.get(id))
      .filter((permission): permission is IamAdminPermission => Boolean(permission));
    const principalSessions = sessions.filter((session) => session.principalId === id || (userId && session.userId === userId));
    const membershipId = text(row.membership_id);
    return {
      id,
      kind: String(row.kind) as IamAdminPrincipal["kind"],
      state: String(row.state) as IamAdminPrincipal["state"],
      authorityRevision: number(row.authority_revision, 1),
      ...(userId ? { compatibilityUserId: userId } : {}),
      displayName: String(row.display_name ?? id),
      ...(text(row.email) ? { email: text(row.email) } : {}),
      ...(text(row.user_name) ? { userName: text(row.user_name) } : {}),
      ...(text(row.source) ? { profileSource: text(row.source) } : {}),
      ...(instant(row.last_login_at) ? { lastAuthenticationAt: instant(row.last_login_at) } : {}),
      ...(membershipId
        ? {
            membership: {
              id: membershipId,
              state: String(row.membership_state) as NonNullable<IamAdminPrincipal["membership"]>["state"],
              authorityRevision: number(row.membership_revision, 1),
            },
          }
        : {}),
      identities: identitiesByPrincipal.get(id) ?? [],
      scopes: membershipId ? (scopesByMembership.get(membershipId) ?? []) : [],
      assignments: principalAssignments,
      effectiveRoles: rolePaths,
      effectivePermissions,
      activeSessionCount: principalSessions.filter((session) => session.state === "CURRENT").length,
      staleSessionCount: principalSessions.filter((session) => session.state === "STALE").length,
      privileged: effectivePermissions.some((permission) => permission.privileged),
    };
  });

  const groups = data.groupRows.map<IamAdminGroup>((row) => {
    const id = String(row.id);
    return {
      id,
      displayName: String(row.display_name),
      source: String(row.source) as IamAdminGroup["source"],
      ownership: String(row.ownership) as IamAdminGroup["ownership"],
      state: String(row.state) as IamAdminGroup["state"],
      ...(text(row.provider_id) ? { providerId: text(row.provider_id) } : {}),
      ...(text(row.provider_key) ? { providerName: text(row.provider_key) } : {}),
      ...(text(row.external_id) ? { externalId: text(row.external_id) } : {}),
      authorityRevision: number(row.authority_revision, 1),
      version: number(row.version, 1),
      members: data.groupMembershipRows
        .filter((membership) => String(membership.group_id) === id)
        .map((membership) => ({
          ...(text(membership.principal_id) ? { principalId: text(membership.principal_id) } : {}),
          userId: String(membership.user_id),
          displayName: String(membership.display_name),
        })),
      assignments: assignments.filter((assignment) => assignment.subjectType === "GROUP" && assignment.subjectId === id),
      updatedAt: instant(row.updated_at) ?? new Date(0).toISOString(),
    };
  });

  const { providers, serviceAccounts, audit } = projectIamAdminExternalSurfaces(data);

  const userPrincipals = principals.filter((principal) => principal.kind === "USER");
  const breakGlassPrincipals = principals.filter((principal) => principal.kind === "BREAK_GLASS");
  const expiringCutoff = Date.now() + 30 * 86_400_000;
  return {
    observedAt: new Date().toISOString(),
    mode: modeTruth(),
    scope,
    summary: {
      authoritativeUsers: userPrincipals.length,
      suspendedMemberships: principals.filter((principal) => principal.membership?.state === "SUSPENDED").length,
      privilegedAssignments: assignments.filter((assignment) => assignment.state === "ACTIVE" && assignment.privilegedPermissionCount > 0).length,
      assignmentsExpiringWithin30Days: assignments.filter((assignment) => assignment.state === "ACTIVE" && assignment.expiresAt && new Date(assignment.expiresAt).getTime() <= expiringCutoff).length,
      usersWithMultipleRoles: userPrincipals.filter((principal) => principal.effectiveRoles.length > 1).length,
      externallyManagedIdentities: principals.flatMap((principal) => principal.identities).filter((identity) => identity.ownership === "EXTERNAL").length,
      staleSessions: sessions.filter((session) => session.state === "STALE").length,
      externallyOwnedGroups: groups.filter((group) => group.ownership === "EXTERNAL").length,
      breakGlassPrincipals: breakGlassPrincipals.length,
    },
    principals: userPrincipals,
    breakGlassPrincipals,
    groups,
    roles,
    assignments,
    sessions,
    providers,
    serviceAccounts,
    audit,
    delegation: {
      privilegedAssignmentWrites: "UNAVAILABLE",
      customRoleWrites: "UNAVAILABLE",
      reason: "IAM-A requires a bounded delegation rule and independent approval for privileged changes. That workflow is not implemented in IAM-B.",
      serverComputedPreview: true,
    },
  };
}
