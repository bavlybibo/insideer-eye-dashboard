import type { PatchCatalogItem, RemediationCampaign } from "@/types/remediation";
import type { EntityScope } from "@/types/tenancy";

export type ExposureControlState = "unknown" | "none" | "partial" | "strong";
export type ExposureReachability = "listener_observed" | "network_observed" | "unknown";
export type ExposureObjectiveState = "open" | "planned" | "in_progress" | "verification_pending" | "verified" | "deferred" | "risk_accepted";
export type ExposureActionability = "ready" | "patch_unavailable" | "patch_untrusted" | "provider_unavailable";

export type ExposurePriorityFactors = {
  exploitEvidence: number;
  exploitLikelihood: number;
  assetCriticality: number;
  reachability: number;
  residualControl: number;
};

export type ExposurePriorityRecord = {
  score: number;
  factors: ExposurePriorityFactors;
  reasons: string[];
  kevPriorityFloorApplied: boolean;
  ransomwarePriorityFloorApplied: boolean;
  uncertainty: string[];
  recommendedDueHours: number;
};

export type ExposureRemediationObjective = EntityScope & {
  id: string;
  cveId: string;
  state: ExposureObjectiveState;
  ownerId: string;
  dueAt: string;
  maintenanceWindow?: { startAt: string; endAt: string };
  controlState: ExposureControlState;
  compensatingControl?: string;
  exceptionReason?: string;
  exceptionExpiresAt?: string;
  priorityScore: number;
  initialAffectedAgentIds: string[];
  initialObservedAt: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  verifiedAt?: string;
  exceptionExpired?: boolean;
};

export type ExposureRemediationOwner = { id: string; name: string; email: string };

export type ExposureBacklogItem = {
  cveId: string;
  severity: string;
  priority: ExposurePriorityRecord;
  affectedEndpointCount: number;
  criticalEndpointCount: number;
  knownExploited: boolean;
  kevStatus: "confirmed" | "not_listed" | "stale_unknown" | "unavailable";
  ransomwareObserved: boolean;
  exploitAvailable: boolean;
  epssProbability?: number | null;
  epssPercentile?: number | null;
  epssStatus: "available" | "not_scored" | "stale" | "unavailable";
  reachability: ExposureReachability;
  patchCandidates: PatchCatalogItem[];
  actionability: ExposureActionability;
  affectedAgentIds: string[];
  lastAssessedAt: string;
  objective?: ExposureRemediationObjective;
  campaign?: RemediationCampaign;
};

export type ExposureRemediationWorkspace = {
  generatedAt: string;
  provider: { executionAvailable: boolean; detail: string };
  signalHealth: { cisaKev: string; epss: string };
  summary: {
    prioritizedCves: number;
    affectedEndpoints: number;
    confirmedKev: number;
    criticalAffectedEndpoints: number;
    overdueObjectives: number;
    verifiedObjectives: number;
  };
  owners: ExposureRemediationOwner[];
  backlog: ExposureBacklogItem[];
};
