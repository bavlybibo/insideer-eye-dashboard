import "server-only";

import { loadIamAdminRows } from "@/repositories/iam-admin.repository";
import { evaluateAssignmentWritePolicy } from "@/services/iam/iam-admin-policy";
import { appliesToScope, buildIamAdminSnapshot } from "@/services/iam/iam-admin-snapshot";
import type {
  IamAdminPermission,
  IamAdminSnapshot,
  IamAssignmentPreview,
  IamAssignmentPreviewInput,
} from "@/types/iam-admin";
import type { EntityScope } from "@/types/tenancy";

export async function getIamAdminSnapshot(scope: EntityScope): Promise<IamAdminSnapshot> {
  return buildIamAdminSnapshot(await loadIamAdminRows(scope), scope);
}

export async function previewIamAssignment(
  scope: EntityScope,
  actorUserId: string,
  input: IamAssignmentPreviewInput,
): Promise<IamAssignmentPreview> {
  const snapshot = await getIamAdminSnapshot(scope);
  const role = snapshot.roles.find((item) => item.id === input.roleId);
  if (!role || role.state !== "ACTIVE") throw new Error("The requested role is not active in this tenant.");

  const principal =
    input.subjectType === "PRINCIPAL"
      ? [...snapshot.principals, ...snapshot.breakGlassPrincipals].find((item) => item.id === input.subjectId)
      : undefined;
  const group = input.subjectType === "GROUP" ? snapshot.groups.find((item) => item.id === input.subjectId) : undefined;
  if (input.subjectType === "PRINCIPAL" && !principal) throw new Error("The requested principal is unavailable.");
  if (input.subjectType === "GROUP" && !group) throw new Error("The requested group is unavailable.");

  const currentPermissions = principal
    ? principal.effectivePermissions
    : [
        ...new Set(
          (group?.assignments ?? [])
            .filter((assignment) => appliesToScope(assignment, scope))
            .flatMap(
              (assignment) =>
                snapshot.roles
                  .find((item) => item.id === assignment.roleId)
                  ?.permissions.map((permission) => permission.id) ?? [],
            ),
        ),
      ]
        .map((id) => snapshot.roles.flatMap((item) => item.permissions).find((permission) => permission.id === id))
        .filter((permission): permission is IamAdminPermission => Boolean(permission));
  const currentIds = new Set(currentPermissions.map((permission) => permission.id));
  const permissionsAdded = role.permissions.filter((permission) => !currentIds.has(permission.id));
  const privilegedAdditions = permissionsAdded.filter((permission) => permission.privileged);
  const actorPrincipal = [...snapshot.principals, ...snapshot.breakGlassPrincipals].find(
    (item) => item.compatibilityUserId === actorUserId,
  );
  const selfEscalation = Boolean(
    actorPrincipal &&
      (principal?.id === actorPrincipal.id ||
        group?.members.some((member) => member.principalId === actorPrincipal.id)) &&
      privilegedAdditions.length,
  );
  const subjectSessions = principal
    ? snapshot.sessions.filter(
        (session) => session.principalId === principal.id && ["CURRENT", "STALE"].includes(session.state),
      )
    : snapshot.sessions.filter(
        (session) =>
          group?.members.some((member) => member.principalId === session.principalId) &&
          ["CURRENT", "STALE"].includes(session.state),
      );
  const scopeExpanded =
    input.scopeType !== "ENVIRONMENT" ||
    input.organizationId !== scope.organizationId ||
    input.environmentId !== scope.environmentId;
  const policy = evaluateAssignmentWritePolicy({
    mode: snapshot.mode.mode,
    roleAssignable: role.assignable,
    legacyCompatibilityRole: Boolean(role.compatibilityLegacyRole),
    subjectKind: principal?.kind ?? "GROUP",
    selfEscalation,
    scopeContained: !scopeExpanded,
    delegationQualified: false,
    independentApprovalPresent: false,
    privilegedAdditions: privilegedAdditions.length,
  });
  return {
    subject: {
      id: input.subjectId,
      label: principal?.displayName ?? group?.displayName ?? input.subjectId,
      type: input.subjectType,
    },
    role: {
      id: role.id,
      label: role.label,
      assignable: role.assignable,
      legacyCompatibility: Boolean(role.compatibilityLegacyRole),
    },
    scope: {
      type: input.scopeType,
      ...(input.organizationId ? { organizationId: input.organizationId } : {}),
      ...(input.environmentId ? { environmentId: input.environmentId } : {}),
    },
    currentPermissionIds: [...currentIds].sort(),
    proposedPermissionIds: [...new Set([...currentIds, ...role.permissions.map((permission) => permission.id)])].sort(),
    permissionsAdded,
    privilegedAdditions,
    affectedSessionCount: subjectSessions.length,
    scopeExpanded,
    selfEscalation,
    commitAllowed: false,
    blockingReasons: policy.reasons,
  };
}
