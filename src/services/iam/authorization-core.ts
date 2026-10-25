import type {
  AuthorizationDecision,
  AuthorizationEffect,
  AuthorizationReasonCode,
  AuthorizationRequest,
  TargetAuthorizationFacts,
} from "@/types/iam-authorization";

export type AuthorizationDecisionDraft = Omit<AuthorizationDecision, "decisionId">;
export type IamAuthorizationMode = "LEGACY" | "SHADOW" | "TARGET";

export function enforcementAllows(
  mode: IamAuthorizationMode,
  legacyAllowed: boolean,
  targetEffect?: "ALLOW" | "DENY",
) {
  if (mode !== "TARGET") return legacyAllowed;
  return legacyAllowed && targetEffect === "ALLOW";
}

function scopeMatches(left: AuthorizationRequest["scope"], right: AuthorizationRequest["scope"]) {
  return (
    left.tenantId === right.tenantId &&
    left.organizationId === right.organizationId &&
    left.environmentId === right.environmentId
  );
}

function decision(
  request: AuthorizationRequest,
  effect: AuthorizationEffect,
  reasonCode: AuthorizationReasonCode,
  facts?: TargetAuthorizationFacts,
): AuthorizationDecisionDraft {
  return {
    effect,
    reasonCode,
    permission: request.permission,
    scope: request.scope,
    principalId: facts?.principal?.id,
    principalKind: request.principal.kind,
    authorityRevision: facts?.membership?.authority_revision,
    catalogVersion: facts?.permission?.catalog_version ?? "1.0.0",
    policyRequired: Boolean(facts?.permission?.policy_required),
    authenticationContext: {
      interactive: Boolean(request.context?.interactive),
      method: request.context?.authenticationMethod
        ?? (request.principal.kind === "SERVICE" ? "service" : "unknown"),
      ...(request.context?.mfa !== undefined ? { mfa: request.context.mfa } : {}),
      ...(request.context?.stepUpPurpose ? { stepUpPurpose: request.context.stepUpPurpose } : {}),
    },
  };
}

export function evaluateTargetAuthorization(
  request: AuthorizationRequest,
  facts: TargetAuthorizationFacts,
): AuthorizationDecisionDraft {
  if (request.resourceScope && !scopeMatches(request.scope, request.resourceScope)) {
    return decision(request, "DENY", "RESOURCE_SCOPE_MISMATCH", facts);
  }
  if (!facts.principal || !facts.membership || !facts.permission) {
    return decision(request, "DENY", "TARGET_NOT_MIGRATED", facts);
  }
  if (facts.principal.kind !== request.principal.kind || facts.principal.state !== "ACTIVE") {
    return decision(request, "DENY", "PRINCIPAL_INACTIVE", facts);
  }
  if (facts.membership.state !== "ACTIVE") {
    return decision(request, "DENY", "MEMBERSHIP_INACTIVE", facts);
  }
  if (!facts.scopeAllowed) return decision(request, "DENY", "SCOPE_NOT_ALLOWED", facts);
  if (request.principal.expectedPrincipalId && request.principal.expectedPrincipalId !== facts.principal.id) {
    return decision(request, "DENY", "AUTHORITY_STALE", facts);
  }
  if (request.principal.expectedMembershipId && request.principal.expectedMembershipId !== facts.membership.id) {
    return decision(request, "DENY", "AUTHORITY_STALE", facts);
  }
  if (
    request.principal.expectedAuthorityRevision !== undefined &&
    request.principal.expectedAuthorityRevision !== facts.membership.authority_revision
  ) {
    return decision(request, "DENY", "AUTHORITY_STALE", facts);
  }
  if (
    request.principal.kind === "SERVICE" &&
    (request.context?.interactive || !facts.permission.service_account_compatible)
  ) {
    return decision(request, "DENY", "PRINCIPAL_KIND_NOT_ALLOWED", facts);
  }
  if (!facts.assignments.has_assignment) return decision(request, "DENY", "NO_ASSIGNMENT", facts);
  if (!facts.assignments.has_current_assignment) {
    return decision(request, "DENY", "ASSIGNMENT_EXPIRED", facts);
  }
  if (!facts.assignments.permission_granted) {
    return decision(request, "DENY", "PERMISSION_NOT_GRANTED", facts);
  }
  return decision(
    request,
    "ALLOW",
    facts.permission.policy_required ? "AUTHORIZED_POLICY_REQUIRED" : "AUTHORIZED",
    facts,
  );
}
