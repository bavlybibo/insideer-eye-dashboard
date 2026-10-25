import type { SessionUser, UserRole } from "@/types/user";

export type Permission =
  | "dashboard.view"
  | "decisions.view"
  | "decisions.assign"
  | "decisions.manage"
  | "investigations.manage"
  | "approvals.request"
  | "approvals.review"
  | "actions.prepare"
  | "actions.execute"
  | "evidence.export"
  | "notes.create"
  | "notes.manage"
  | "devices.view"
  | "devices.manage"
  | "devices.isolate"
  | "agents.view"
  | "agents.manage"
  | "agents.enroll"
  | "agents.release.view"
  | "agents.backend_readiness.view"
  | "agents.command.view"
  | "agents.command.create"
  | "agents.command.cancel"
  | "agents.credentials.revoke"
  | "support.view"
  | "support.message"
  | "support.manage"
  | "support.assign"
  | "support.note"
  | "support.resolve"
  | "support.escalate"
  | "support.remote.view"
  | "support.remote.control"
  | "support.remote.elevation"
  | "support.remote.it_action"
  | "support.remote.end"
  | "users.view"
  | "users.manage"
  | "applications.view"
  | "network.view"
  | "network.connection.view"
  | "network.evidence.view"
  | "network.investigation.create"
  | "network.investigation.update"
  | "network.action.request_block"
  | "network.action.request_isolation"
  | "network.risk.accept"
  | "network.sensor.view"
  | "network.sensor.manage"
  | "network.observations.ingest"
  | "network.sensor.heartbeat"
  | "network.export"
  | "assets.view"
  | "risk.view"
  | "incidents.view"
  | "incidents.manage"
  | "policies.view"
  | "policies.manage"
  | "compliance.view"
  | "vulnerabilities.view"
  | "analytics.view"
  | "organization.view"
  | "organization.manage"
  | "organization.environments.manage"
  | "organization.roles.manage"
  | "organization.directory.manage"
  | "organization.platform_health.view"
  | "team.view"
  | "team.manage"
  | "integrations.view"
  | "integrations.manage"
  | "access.view"
  | "access.manage"
  | "audit.view"
  | "settings.view"
  | "settings.manage"
  | "soc.view"
  | "soc.response.manage"
  | "detections.view"
  | "detections.manage"
  | "hunting.view"
  | "hunting.manage"
  | "hunting.export"
  | "exposure.sync"
  | "exposure.criticality.manage"
  | "policies.rollout"
  | "remediation.view"
  | "remediation.manage"
  | "remediation.approve"
  | "privilege.view"
  | "privilege.manage"
  | "privilege.approve"
  | "employee.portal"
  | "service_accounts.manage"
  | "platform.restore.request"
  | "platform.restore.approve"
  | "retention.manage"
  | "audit.export";


export type StepUpPurpose = "remote_control" | "remote_elevation" | "remote_it_action";

export type AuthenticationAssurance = {
  method: "oidc" | "break_glass" | "local";
  authenticatedAt: string;
  amr: string[];
  acr?: string;
  mfa: boolean;
  authTimeVerified: boolean;
  stepUpPurpose?: StepUpPurpose;
};

export type LoginCredentials = {
  email: string;
  password: string;
  rememberMe: boolean;
  breakGlassReason?: string;
  returnTo?: string;
};


export const registrationRequestStatuses = ["pending", "reviewed", "rejected", "fulfilled"] as const;
export type RegistrationRequestStatus = (typeof registrationRequestStatuses)[number];

export type RegistrationRequestInput = {
  fullName: string;
  email: string;
  organization?: string;
  department?: string;
  accessReason: string;
};

export type RegistrationAccessRequest = {
  id: string;
  tenantId: string;
  organizationId: string;
  environmentId: string;
  email: string;
  fullName: string;
  organization?: string;
  department?: string;
  accessReason: string;
  status: RegistrationRequestStatus;
  requestCount: number;
  createdAt: string;
  updatedAt: string;
  lastRequestedAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
  reviewNotes?: string;
};

export type RegistrationRequestAction = "mark_reviewed" | "reject" | "mark_fulfilled" | "reopen";

export type LoginResponse = {
  user: SessionUser;
  redirectTo: string;
};

export type AuthSessionResponse = {
  user: SessionUser | null;
};

export type AuthCapabilities = {
  oidcEnabled: boolean;
  localBreakGlassEnabled: boolean;
  providerLabel: string;
  tenantLabel: string;
};

export type PermissionScope = {
  departments?: string[];
  environments?: string[];
  locations?: string[];
  deviceGroups?: string[];
  businessServices?: string[];
  deviceTypes?: string[];
};

export type PermissionConditions = {
  requiresApprovalForCriticalAssets?: boolean;
  requiresReauthentication?: boolean;
  expiresAt?: string;
};

export type PermissionGrant = {
  resource: string;
  action: string;
  scope?: PermissionScope;
  conditions?: PermissionConditions;
};

export type CustomRole = {
  id: string;
  name: string;
  description: string;
  grants: PermissionGrant[];
  clonedFromRoleId?: string;
  isBuiltIn: boolean;
};
