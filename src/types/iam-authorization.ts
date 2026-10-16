import type { Permission } from "@/types/auth";
import type { EntityScope } from "@/types/tenancy";

export type IamPrincipalKind = "USER" | "SERVICE" | "BREAK_GLASS" | "SYSTEM";
export type AuthorizationEffect = "ALLOW" | "DENY";
export type AuthorizationOperationKind = "READ" | "MUTATION" | "PRIVILEGED";

export type AuthorizationReasonCode =
  | "AUTHORIZED"
  | "AUTHORIZED_POLICY_REQUIRED"
  | "AUTHENTICATION_REQUIRED"
  | "TARGET_NOT_MIGRATED"
  | "PRINCIPAL_INACTIVE"
  | "MEMBERSHIP_INACTIVE"
  | "SCOPE_NOT_ALLOWED"
  | "NO_ASSIGNMENT"
  | "PERMISSION_NOT_GRANTED"
  | "ASSIGNMENT_EXPIRED"
  | "PRINCIPAL_KIND_NOT_ALLOWED"
  | "AUTHORITY_STALE"
  | "RESOURCE_SCOPE_MISMATCH"
  | "INTERNAL_AUTHORITY_UNAVAILABLE";

export type AuthorizationPrincipalReference = {
  kind: IamPrincipalKind;
  compatibilityUserId?: string;
  serviceAccountId?: string;
  expectedPrincipalId?: string;
  expectedMembershipId?: string;
  expectedAuthorityRevision?: number;
};

export type AuthorizationDecision = {
  decisionId: string;
  effect: AuthorizationEffect;
  reasonCode: AuthorizationReasonCode;
  permission: Permission;
  scope: EntityScope;
  principalId?: string;
  principalKind: IamPrincipalKind;
  authorityRevision?: number;
  catalogVersion: string;
  policyRequired: boolean;
  authenticationContext: {
    interactive: boolean;
    method: "oidc" | "break_glass" | "local" | "service" | "unknown";
    mfa?: boolean;
    stepUpPurpose?: "remote_control" | "remote_elevation" | "remote_it_action";
  };
};

export type AuthorizationRequest = {
  principal: AuthorizationPrincipalReference;
  permission: Permission;
  scope: EntityScope;
  resourceScope?: EntityScope;
  context?: {
    interactive: boolean;
    authenticationMethod?: "oidc" | "break_glass" | "local" | "service";
    mfa?: boolean;
    stepUpPurpose?: "remote_control" | "remote_elevation" | "remote_it_action";
  };
};

export type TargetAuthorizationFacts = {
  principal: {
    id: string;
    kind: IamPrincipalKind;
    state: "ACTIVE" | "DISABLED" | "TOMBSTONED";
  } | null;
  membership: {
    id: string;
    state: "ACTIVE" | "SUSPENDED" | "REVOKED";
    authority_revision: number;
  } | null;
  scopeAllowed: boolean;
  permission: {
    privileged: boolean;
    policy_required: boolean;
    service_account_compatible: boolean;
    catalog_version: string;
  } | null;
  assignments: {
    has_assignment: boolean;
    has_current_assignment: boolean;
    permission_granted: boolean;
  };
};

export type AuthorizationComparison = {
  legacyEffect: AuthorizationEffect;
  target: AuthorizationDecision;
  parity: "MATCH" | "TARGET_ALLOW_EXPANSION" | "TARGET_DENY_REGRESSION";
  operationKind: AuthorizationOperationKind;
};
