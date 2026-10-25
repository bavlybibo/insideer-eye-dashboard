import type { EntityScope } from "@/types/tenancy";

export const remediationRingIds = ["canary", "pilot", "broad", "production"] as const;
export type RemediationRingId = (typeof remediationRingIds)[number];

export const remediationRingDefaults: Record<RemediationRingId, number> = {
  canary: 1,
  pilot: 10,
  broad: 50,
  production: 100,
};

export const patchSources = ["windows_quality", "windows_feature", "third_party"] as const;
export type PatchSource = (typeof patchSources)[number];
export const patchSeverities = ["critical", "high", "medium", "low", "unknown"] as const;
export type PatchSeverity = (typeof patchSeverities)[number];
export const rebootRequirements = ["none", "recommended", "required"] as const;
export type RebootRequirement = (typeof rebootRequirements)[number];
export const patchCatalogStates = ["available", "superseded", "withdrawn"] as const;
export type PatchCatalogState = (typeof patchCatalogStates)[number];

export type PatchTrust = {
  sourceVerified: boolean;
  signer?: string;
  sha256?: string;
  packageLocator?: string;
  trustDetail: string;
};

export type PatchCatalogItem = EntityScope & {
  id: string;
  source: PatchSource;
  provider: string;
  providerPatchId: string;
  vendor: string;
  productId: string;
  productName: string;
  targetVersion: string;
  affectedVersions: string[];
  releaseAt: string;
  severity: PatchSeverity;
  cveIds: string[];
  knownExploited: boolean;
  rebootRequirement: RebootRequirement;
  rollbackSupported: boolean;
  state: PatchCatalogState;
  trust: PatchTrust;
  importedBy: string;
  importedAt: string;
  updatedAt: string;
};

export const remediationCampaignStates = [
  "draft",
  "assessing",
  "awaiting_approval",
  "approved",
  "deploying",
  "paused",
  "verifying",
  "completed",
  "failed",
  "rolled_back",
  "cancelled",
] as const;
export type RemediationCampaignState = (typeof remediationCampaignStates)[number];

export const remediationTargetStates = [
  "eligible",
  "excluded",
  "queued",
  "installing",
  "reboot_pending",
  "verifying",
  "succeeded",
  "failed",
  "rolled_back",
  "exception",
] as const;
export type RemediationTargetState = (typeof remediationTargetStates)[number];

export const remediationWaveStates = [
  "planned",
  "ready",
  "running",
  "paused",
  "verifying",
  "completed",
  "failed",
  "rolled_back",
] as const;
export type RemediationWaveState = (typeof remediationWaveStates)[number];

export type RemediationRebootPolicy = {
  mode: "notify_defer" | "deadline" | "maintenance_only" | "never_force";
  graceMinutes: number;
  deadlineHours: number;
  allowOutsideActiveHours: boolean;
};

export type RemediationRetryPolicy = {
  maxAttempts: number;
  backoffMinutes: number;
};

export type RemediationVerificationPolicy = {
  strategy: "inventory_version" | "provider_receipt";
  timeoutMinutes: number;
  minimumWaveSuccessPercent: number;
  maximumWaveFailurePercent: number;
};

export type RemediationCampaign = EntityScope & {
  id: string;
  name: string;
  patchId: string;
  exposureObjectiveId?: string;
  state: RemediationCampaignState;
  ownerId: string;
  dueAt?: string;
  maintenanceWindow?: { startAt: string; endAt: string };
  approvalRequired: boolean;
  approvedBy?: string;
  approvedAt?: string;
  createdAt: string;
  updatedAt: string;
  startedAt?: string;
  completedAt?: string;
  version: number;
  rebootPolicy: RemediationRebootPolicy;
  retryPolicy: RemediationRetryPolicy;
  verificationPolicy: RemediationVerificationPolicy;
  targetCount: number;
  eligibleCount: number;
  exceptionCount: number;
  succeededCount: number;
  failedCount: number;
  currentRing?: RemediationRingId;
  executionProvider: string;
  providerState: "not_configured" | "ready" | "degraded";
};

export type RemediationTarget = EntityScope & {
  campaignId: string;
  agentId: string;
  deviceId: string;
  hostname: string;
  ring: RemediationRingId;
  state: RemediationTargetState;
  currentVersion?: string;
  targetVersion: string;
  riskScore: number;
  criticality: "tier0" | "tier1" | "tier2" | "tier3" | "unclassified";
  applicability: "affected" | "not_affected" | "unknown";
  attemptCount: number;
  lastAttemptAt?: string;
  lastError?: string;
  rebootRequired: boolean;
  verifiedAt?: string;
};

export type RemediationWave = EntityScope & {
  id: string;
  campaignId: string;
  ring: RemediationRingId;
  order: number;
  state: RemediationWaveState;
  targetCount: number;
  succeededCount: number;
  failedCount: number;
  verificationPendingCount: number;
  startedAt?: string;
  completedAt?: string;
};

export type RemediationAttemptRecord = {
  id: string;
  campaignId: string;
  agentId: string;
  waveId?: string;
  attemptNumber: number;
  operation: "install" | "rollback";
  state: "queued" | "submitted" | "installing" | "reboot_pending" | "verifying" | "succeeded" | "failed" | "rolled_back";
  provider: string;
  requestedBy: string;
  requestedAt: string;
  finishedAt?: string;
  providerReference?: string;
  errorCode?: string;
  errorDetail?: string;
};

export const remediationExceptionTypes = ["defer", "exclude", "risk_acceptance", "incompatible"] as const;
export type RemediationExceptionType = (typeof remediationExceptionTypes)[number];

export type RemediationException = EntityScope & {
  id: string;
  campaignId: string;
  agentId: string;
  exceptionType: RemediationExceptionType;
  reason: string;
  createdBy: string;
  createdAt: string;
  expiresAt?: string;
  compensatingControl?: string;
};

export type RemediationWorkspace = {
  generatedAt: string;
  provider: {
    mode: string;
    executionAvailable: boolean;
    detail: string;
  };
  summary: {
    catalogAvailable: number;
    affectedEndpoints: number;
    activeCampaigns: number;
    verificationPending: number;
    exceptions: number;
    failedTargets: number;
  };
  rings: Array<{ id: RemediationRingId; cumulativePercent: number }>;
  catalog: Array<PatchCatalogItem & { affectedEndpointCount: number }>;
  campaigns: Array<RemediationCampaign & { waves: RemediationWave[] }>;
};

export const privilegePolicyStates = ["draft", "enabled", "disabled", "deprecated"] as const;
export type PrivilegePolicyState = (typeof privilegePolicyStates)[number];
export const privilegeApprovalModes = ["support_approved", "policy_approved"] as const;
export type PrivilegeApprovalMode = (typeof privilegeApprovalModes)[number];
export const privilegeTargetKinds = ["file_hash", "publisher", "package"] as const;
export type PrivilegeTargetKind = (typeof privilegeTargetKinds)[number];

export type EndpointPrivilegePolicy = EntityScope & {
  id: string;
  name: string;
  description: string;
  state: PrivilegePolicyState;
  approvalMode: PrivilegeApprovalMode;
  targetKind: PrivilegeTargetKind;
  targetValue: string;
  maximumDurationMinutes: number;
  requireReason: boolean;
  allowChildProcessInheritance: boolean;
  ownerId: string;
  version: number;
  createdAt: string;
  updatedAt: string;
};

export const privilegeRequestStates = ["requested", "approved", "denied", "expired", "active", "completed", "failed"] as const;
export type PrivilegeRequestState = (typeof privilegeRequestStates)[number];

export type EndpointPrivilegeRequest = EntityScope & {
  id: string;
  policyId: string;
  agentId: string;
  deviceId: string;
  requestedBy: string;
  reason: string;
  requestedAt: string;
  expiresAt: string;
  state: PrivilegeRequestState;
  approvedBy?: string;
  approvedAt?: string;
  providerState: "policy_only" | "provider_pending" | "enforced" | "failed";
  providerReference?: string;
};

export type EndpointPrivilegeWorkspace = {
  generatedAt: string;
  enforcementCapability: {
    available: boolean;
    detail: string;
  };
  policies: EndpointPrivilegePolicy[];
  requests: EndpointPrivilegeRequest[];
  summary: {
    enabledPolicies: number;
    pendingRequests: number;
    activeElevations: number;
    failedRequests: number;
  };
};
