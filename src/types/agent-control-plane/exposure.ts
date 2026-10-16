import type { EntityScope } from "@/types/tenancy";

export type SoftwareInventoryItem = {
  softwareId: string;
  vendor: string;
  name: string;
  version: string;
  architecture: string;
  scope: string;
  installSource: string;
  productCodeCpe?: string | null;
  endOfSupportStatus?: string | null;
  observedAt: string;
};

export type SoftwareInventorySnapshot = {
  schemaVersion: "software-inventory-v1";
  snapshotId: string;
  deviceId: string;
  observedAt: string;
  items: SoftwareInventoryItem[];
};

export type ProviderSignalState = "available" | "stale" | "partial" | "unavailable";
export type KevFindingState = "confirmed" | "not_listed" | "stale_unknown" | "unavailable";
export type EpssFindingState = "available" | "not_scored" | "stale" | "unavailable";

export type SoftwareExposureFinding = {
  cveId: string;
  softwareId: string;
  softwareName: string;
  softwareVersion: string;
  severity: string;
  cvssScore?: number | null;
  knownExploited: boolean;
  kevStatus?: KevFindingState;
  kevDateAdded?: string | null;
  exploitAvailable: boolean;
  ransomwareObserved: boolean;
  epssProbability?: number | null;
  epssPercentile?: number | null;
  epssScoreDate?: string | null;
  epssStatus?: EpssFindingState;
  fixedVersion?: string | null;
  exposureScore: number;
  scoreReasons: string[];
  provider: string;
  providerUpdatedAt: string;
};

export type ExposureAssessmentResponse = {
  schemaVersion: "software-exposure-v1";
  assessmentId: string;
  inventorySnapshotId: string;
  provider: string;
  assessedAt: string;
  findings: SoftwareExposureFinding[];
  matchedSoftwareCount: number;
  unsupportedSoftwareCount: number;
  endOfSupportSoftwareCount: number;
  signalHealth?: {
    nvd: ProviderSignalState;
    cisaKev: ProviderSignalState;
    epss: ProviderSignalState;
  };
};

export type StoredSoftwareInventory = EntityScope & {
  agentId: string;
  receivedAt: string;
  snapshot: SoftwareInventorySnapshot;
};

export type StoredExposureAssessment = EntityScope & {
  agentId: string;
  deviceId: string;
  assessment: ExposureAssessmentResponse;
};

export type AgentExposureSummary = {
  agentId: string;
  inventory?: SoftwareInventorySnapshot;
  assessment?: ExposureAssessmentResponse;
  providerConfigured: boolean;
  lastObservedAt?: string;
};

export type HuntingFilter = {
  field: string;
  operator: "eq" | "neq" | "contains" | "in" | "gte" | "lte";
  value: string | number | boolean | Array<string | number | boolean>;
};

export type HuntingQueryInput = {
  table: string;
  timeRangeHours: number;
  filters: HuntingFilter[];
  project: string[];
  limit: number;
  actor?: string;
};
