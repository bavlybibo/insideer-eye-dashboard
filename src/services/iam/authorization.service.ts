import "server-only";

import { createHash, randomUUID } from "node:crypto";

import { ROLE_PERMISSIONS } from "@/config/rbac";
import {
  listTargetEffectivePermissions,
  loadTargetAuthorizationFacts,
  recordAuthorizationDecision,
} from "@/repositories/iam-authorization.repository";
import { evaluateTargetAuthorization, type IamAuthorizationMode } from "@/services/iam/authorization-core";
import type { Permission } from "@/types/auth";
import type { AuthSessionRecord } from "@/types/insider-risk";
import type { SessionUser } from "@/types/user";
import type {
  AuthorizationComparison,
  AuthorizationDecision,
  AuthorizationOperationKind,
  AuthorizationRequest,
} from "@/types/iam-authorization";

export { enforcementAllows } from "@/services/iam/authorization-core";

export function iamAuthorizationMode() {
  const configured = process.env.IAM_AUTHORIZATION_MODE?.trim().toLowerCase();
  if (configured === "shadow") return "SHADOW";
  if (configured === "target") return "TARGET";
  return "LEGACY";
}

export async function resolveEffectivePermissionsForSession(
  user: SessionUser,
  session: AuthSessionRecord,
): Promise<Permission[]> {
  const legacyPermissions = [...ROLE_PERMISSIONS[user.role]];
  if (iamAuthorizationMode() !== "TARGET") return legacyPermissions;

  try {
    const targetPermissions = new Set(await listTargetEffectivePermissions(user, {
      kind: session.authenticationMethod === "break_glass" ? "BREAK_GLASS" : "USER",
      compatibilityUserId: user.id,
      expectedPrincipalId: session.targetPrincipalId,
      expectedMembershipId: session.targetMembershipId,
      expectedAuthorityRevision: session.targetAuthorityRevision,
    }));
    return legacyPermissions.filter((permission) => targetPermissions.has(permission));
  } catch {
    return [];
  }
}

export async function authorizeTarget(request: AuthorizationRequest): Promise<AuthorizationDecision> {
  try {
    const facts = await loadTargetAuthorizationFacts(request.scope, request.principal, request.permission);
    return {
      decisionId: `iad_${randomUUID().replaceAll("-", "")}`,
      ...evaluateTargetAuthorization(request, facts),
    };
  } catch {
    return {
      decisionId: `iad_${randomUUID().replaceAll("-", "")}`,
      effect: "DENY",
      reasonCode: "INTERNAL_AUTHORITY_UNAVAILABLE",
      permission: request.permission,
      scope: request.scope,
      principalKind: request.principal.kind,
      catalogVersion: "1.0.0",
      policyRequired: false,
      authenticationContext: {
        interactive: Boolean(request.context?.interactive),
        method: request.context?.authenticationMethod
          ?? (request.principal.kind === "SERVICE" ? "service" : "unknown"),
        ...(request.context?.mfa !== undefined ? { mfa: request.context.mfa } : {}),
        ...(request.context?.stepUpPurpose ? { stepUpPurpose: request.context.stepUpPurpose } : {}),
      },
    };
  }
}

export async function compareAuthorization(
  request: AuthorizationRequest,
  legacyAllowed: boolean,
  operationKind: AuthorizationOperationKind,
  correlationId = `iac_${randomUUID().replaceAll("-", "")}`,
): Promise<AuthorizationComparison> {
  const target = await authorizeTarget(request);
  const legacyEffect = legacyAllowed ? "ALLOW" : "DENY";
  const parity =
    legacyEffect === target.effect
      ? "MATCH"
      : target.effect === "ALLOW"
        ? "TARGET_ALLOW_EXPANSION"
        : "TARGET_DENY_REGRESSION";
  const effectiveOperationKind = target.policyRequired ? "PRIVILEGED" : operationKind;
  const comparison: AuthorizationComparison = {
    legacyEffect,
    target,
    parity,
    operationKind: effectiveOperationKind,
  };
  if (parity !== "MATCH" || effectiveOperationKind !== "READ") {
    const scopeHash = createHash("sha256")
      .update(`${request.scope.tenantId}|${request.scope.organizationId}|${request.scope.environmentId}`)
      .digest("hex");
    try {
      await recordAuthorizationDecision(target, comparison, scopeHash, correlationId);
    } catch {
      // Shadow evidence failure never grants target authority; legacy remains enforcing in IAM-B.
    }
  }
  return comparison;
}
