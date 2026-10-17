import type { BehaviorTruthClass, NormalizedTelemetryEvent } from "@/types/insider-risk";
import type { EntityScope } from "@/types/tenancy";

export const filePolicyStates = ["draft", "enabled", "disabled", "invalid"] as const;
export type FilePolicyState = (typeof filePolicyStates)[number];

export const filePolicyConditionKinds = [
  "sha256",
  "file_identity",
  "path_hash",
  "motw_zone",
  "extension",
  "removable_destination",
  "usb_device_identity",
  "endpoint",
  "file_open",
  "download_url",
  "exact_copy",
  "user_file_causality",
  "process_file_causality",
] as const;
export type FilePolicyConditionKind = (typeof filePolicyConditionKinds)[number];

export const filePolicyActions = [
  "audit",
  "alert",
  "block_hash",
  "quarantine",
  "removable_read_only",
  "deny_removable_storage",
] as const;
export type FilePolicyAction = (typeof filePolicyActions)[number];

export type FilePolicyCondition = {
  id: string;
  kind: FilePolicyConditionKind;
  values: string[];
};

export type FilePolicy = EntityScope & {
  id: string;
  name: string;
  description: string;
  state: FilePolicyState;
  mode: "preview" | "enforce";
  conditions: FilePolicyCondition[];
  action: FilePolicyAction;
  priority: number;
  endpointIds: string[];
  reason: string;
  createdBy: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
  revision: number;
};

export type FilePolicyWriteInput = Pick<
  FilePolicy,
  "name" | "description" | "state" | "mode" | "conditions" | "action" | "priority" | "endpointIds" | "reason"
> & { expectedRevision?: number };

export type FilePolicySupportClass =
  | "SUPPORTED_AUTHORITATIVE"
  | "SUPPORTED_OBSERVED"
  | "SUPPORTED_CORRELATED"
  | "UNSUPPORTED";

export type FilePolicyConditionReadiness = {
  kind: FilePolicyConditionKind;
  support: FilePolicySupportClass;
  provider: string;
  truthClass: BehaviorTruthClass | "SCOPE_AUTHORITY" | "UNAVAILABLE";
  matchingPrecision: string;
  runtimeCost: "low" | "bounded";
  privacyImpact: string;
  enforcementCapability: string;
  rollbackCapability: string;
  verificationCapability: string;
  limitation?: string;
};

export type FilePolicyReadiness = {
  state: "CONFIGURED" | "MATCHABLE" | "PROVIDER_READY" | "ENFORCEMENT_READY" | "DEGRADED" | "UNAVAILABLE";
  configured: boolean;
  matchable: boolean;
  providerReady: boolean;
  enforcementReady: boolean;
  verification: string;
  rollback: string;
  limitations: string[];
  conditions: FilePolicyConditionReadiness[];
};

export type FilePolicyMatch = EntityScope & {
  id: string;
  policyId: string;
  policyRevision: number;
  eventId: string;
  agentId: string;
  deviceId: string;
  truthClass: BehaviorTruthClass;
  action: FilePolicyAction;
  actionState: "preview" | "recorded" | "approval_pending" | "queued" | "completed" | "failed" | "unavailable";
  commandId?: string;
  summary: string;
  verification: string;
  rollback?: string;
  matchedAt: string;
  event: Pick<NormalizedTelemetryEvent, "eventType" | "occurredAt" | "file" | "behavior" | "usb">;
};

export type FilePolicyWorkspace = {
  generatedAt: string;
  policies: Array<FilePolicy & { readiness: FilePolicyReadiness; matchCount: number; lastMatchAt?: string }>;
  matches: FilePolicyMatch[];
};

