export type IamAdminMode = "LEGACY" | "SHADOW" | "TARGET";
export type IamPrincipalState = "ACTIVE" | "DISABLED" | "TOMBSTONED";
export type IamMembershipState = "ACTIVE" | "SUSPENDED" | "REVOKED";

export type IamAdminModeTruth = {
  mode: IamAdminMode;
  targetModel: "READY";
  compatibilityVeto: "ACTIVE" | "NOT_APPLICABLE";
  targetAuthorityEnforcing: boolean;
  targetMutationsEffective: boolean;
  statement: string;
};

export type IamAdminIdentity = {
  id: string;
  kind: "OIDC" | "SCIM" | "LOCAL_BREAK_GLASS" | "ADMIN";
  ownership: "LOCAL" | "EXTERNAL";
  state: "ACTIVE" | "DISABLED" | "TOMBSTONED";
  providerId: string;
  providerName: string;
  issuer?: string;
  subject?: string;
  externalId?: string;
  profileEmail?: string;
};

export type IamAdminScope = {
  id: string;
  type: "ORGANIZATION" | "ENVIRONMENT";
  organizationId: string;
  environmentId?: string;
};

export type IamAdminPermission = {
  id: string;
  domain: string;
  description: string;
  privileged: boolean;
  allowedScopeTypes: string[];
  auditRequired: boolean;
  policyRequired: boolean;
  serviceAccountCompatible: boolean;
  catalogVersion: string;
};

export type IamAdminRole = {
  id: string;
  key: string;
  label: string;
  kind: "BUILT_IN" | "CUSTOM";
  state: "ACTIVE" | "RETIRED";
  assignable: boolean;
  compatibilityLegacyRole?: string;
  catalogVersion: string;
  permissions: IamAdminPermission[];
  assigneeCount: number;
  privilegedPermissionCount: number;
};

export type IamAdminAssignment = {
  id: string;
  subjectType: "PRINCIPAL" | "GROUP";
  subjectId: string;
  subjectLabel: string;
  roleId: string;
  roleKey: string;
  roleLabel: string;
  roleKind: "BUILT_IN" | "CUSTOM";
  roleAssignable: boolean;
  compatibilityLegacyRole?: string;
  scopeType: "TENANT" | "ORGANIZATION" | "ENVIRONMENT";
  organizationId?: string;
  environmentId?: string;
  createdByPrincipalId?: string;
  createdByLabel?: string;
  reason: string;
  startsAt: string;
  expiresAt?: string;
  version: number;
  state: "SCHEDULED" | "ACTIVE" | "EXPIRED";
  permissionCount: number;
  privilegedPermissionCount: number;
};

export type IamAdminSession = {
  id: string;
  principalId?: string;
  userId: string;
  userName: string;
  authenticationMethod: "oidc" | "break_glass" | "local" | "unknown";
  mfaAuthenticated: boolean;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  scope: { tenantId: string; organizationId: string; environmentId: string };
  boundAuthorityRevision?: number;
  currentAuthorityRevision?: number;
  staleAt?: string;
  staleReason?: string;
  revokedAt?: string;
  revokedBy?: string;
  revocationReason?: string;
  state: "CURRENT" | "STALE" | "REVOKED" | "EXPIRED";
  breakGlass: boolean;
  stepUpPurpose?: string;
};

export type IamAdminPrincipal = {
  id: string;
  kind: "USER" | "BREAK_GLASS";
  state: IamPrincipalState;
  authorityRevision: number;
  compatibilityUserId?: string;
  displayName: string;
  email?: string;
  userName?: string;
  profileSource?: string;
  lastAuthenticationAt?: string;
  membership?: {
    id: string;
    state: IamMembershipState;
    authorityRevision: number;
  };
  identities: IamAdminIdentity[];
  scopes: IamAdminScope[];
  assignments: IamAdminAssignment[];
  effectiveRoles: Array<{ id: string; key: string; label: string; source: "DIRECT" | "GROUP"; sourceLabel?: string }>;
  effectivePermissions: IamAdminPermission[];
  activeSessionCount: number;
  staleSessionCount: number;
  privileged: boolean;
};

export type IamAdminGroup = {
  id: string;
  displayName: string;
  source: "LOCAL" | "OIDC_CLAIM" | "SCIM";
  ownership: "LOCAL" | "EXTERNAL";
  state: "ACTIVE" | "DISABLED" | "TOMBSTONED";
  providerId?: string;
  providerName?: string;
  externalId?: string;
  authorityRevision: number;
  version: number;
  members: Array<{ principalId?: string; userId: string; displayName: string }>;
  assignments: IamAdminAssignment[];
  updatedAt: string;
};

export type IamAdminProvider = {
  id: string;
  key: string;
  kind: "OIDC" | "SCIM" | "LOCAL";
  ownership: "LOCAL" | "EXTERNAL";
  state: "ACTIVE" | "DISABLED";
  issuer?: string;
  configurationReference: string;
  identityCount: number;
  mappedGroupCount: number;
  verifierStatus: "QUALIFIED" | "NOT_APPLICABLE";
  allowedAlgorithms: string[];
  updatedAt: string;
};

export type IamAdminServiceAccount = {
  id: string;
  principalId?: string;
  name: string;
  description: string;
  state: "active" | "disabled";
  permissions: string[];
  ownerId: string;
  lastUsedAt?: string;
  activeCredential?: {
    keyId: string;
    secretPrefix: string;
    issuedAt: string;
    expiresAt: string;
    lastUsedAt?: string;
  };
  updatedAt: string;
};

export type IamAdminAuditEvent = {
  id: string;
  kind: "AUTHORITY_MUTATION" | "AUTHORIZATION_DECISION";
  actor?: string;
  action: string;
  target?: string;
  scope: string;
  reason?: string;
  result: string;
  decisionId?: string;
  correlationId?: string;
  authorityRevision?: number;
  authenticationContext?: { method?: string; interactive?: boolean; mfa?: boolean };
  occurredAt: string;
};

export type IamAdminSnapshot = {
  observedAt: string;
  mode: IamAdminModeTruth;
  scope: { tenantId: string; organizationId: string; environmentId: string };
  summary: {
    authoritativeUsers: number;
    suspendedMemberships: number;
    privilegedAssignments: number;
    assignmentsExpiringWithin30Days: number;
    usersWithMultipleRoles: number;
    externallyManagedIdentities: number;
    staleSessions: number;
    externallyOwnedGroups: number;
    breakGlassPrincipals: number;
  };
  principals: IamAdminPrincipal[];
  breakGlassPrincipals: IamAdminPrincipal[];
  groups: IamAdminGroup[];
  roles: IamAdminRole[];
  assignments: IamAdminAssignment[];
  sessions: IamAdminSession[];
  providers: IamAdminProvider[];
  serviceAccounts: IamAdminServiceAccount[];
  audit: IamAdminAuditEvent[];
  delegation: {
    privilegedAssignmentWrites: "UNAVAILABLE";
    customRoleWrites: "UNAVAILABLE";
    reason: string;
    serverComputedPreview: true;
  };
};

export type IamAssignmentPreviewInput = {
  subjectType: "PRINCIPAL" | "GROUP";
  subjectId: string;
  roleId: string;
  scopeType: "TENANT" | "ORGANIZATION" | "ENVIRONMENT";
  organizationId?: string;
  environmentId?: string;
};

export type IamAssignmentPreview = {
  subject: { id: string; label: string; type: "PRINCIPAL" | "GROUP" };
  role: { id: string; label: string; assignable: boolean; legacyCompatibility: boolean };
  scope: { type: "TENANT" | "ORGANIZATION" | "ENVIRONMENT"; organizationId?: string; environmentId?: string };
  currentPermissionIds: string[];
  proposedPermissionIds: string[];
  permissionsAdded: IamAdminPermission[];
  privilegedAdditions: IamAdminPermission[];
  affectedSessionCount: number;
  scopeExpanded: boolean;
  selfEscalation: boolean;
  commitAllowed: false;
  blockingReasons: string[];
};
