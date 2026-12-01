import type { NormalizedTelemetryEvent, SecurityAuditEvent } from "@/types/insider-risk";
import type { EntityScope } from "@/types/tenancy";

export const agentCommandTypes = [
  "collect_snapshot",
  "refresh_policy",
  "flush_event_queue",
  "restart_agent",
  "run_connection_test",
  "terminate_process",
  "lock_workstation",
  "restrict_usb_storage",
  "restore_usb_storage",
  "isolate_network",
  "release_network",
  "terminate_process_tree",
  "quarantine_file",
  "restore_quarantined_file",
  "block_file_hash",
  "unblock_file_hash",
  "isolate_program_network",
  "release_program_network",
  "collect_forensic_package",
  "set_removable_read_only",
  "restore_removable_write_access",
  "disable_usb_device",
  "enable_usb_device",
] as const;

export type AgentCommandType = (typeof agentCommandTypes)[number];

export type AgentJsonPrimitive = string | number | boolean | null;
export type AgentJsonValue = AgentJsonPrimitive | AgentJsonValue[] | { [key: string]: AgentJsonValue };
export type AgentJsonObject = { [key: string]: AgentJsonValue };

export const agentCommandStates = [
  "draft",
  "approval_pending",
  "approved",
  "queued",
  "delivered",
  "acknowledged",
  "running",
  "verifying",
  "completed",
  "failed",
  "rolled_back",
  "cancelled",
  "expired",
] as const;

export type AgentCommandState = (typeof agentCommandStates)[number];

export type AgentCommandTrustEnvelope = {
  algorithm: "ed25519" | string;
  keyId: string;
  nonce: string;
  audienceDeviceId: string;
  issuedAt: string;
  signature: string;
};

export type AgentCommandExecutionReceipt = {
  schemaVersion: "1.0" | string;
  commandId: string;
  commandType: string;
  agentReceivedAt: string;
  executionStartedAt: string;
  verificationObservedAt: string;
  verificationState: string;
  targetVerified: boolean;
  rollbackAvailable: boolean;
  rollbackCommand?: string;
};

export type AgentCommandApproval = {
  approved: boolean;
  approvalId: string;
  approvedAt: string;
  approvedBy?: string;
};

export type AgentCommand = EntityScope & {
  id: string;
  agentId: string;
  commandType: AgentCommandType;
  state: AgentCommandState;
  approval?: AgentCommandApproval;
  trust?: AgentCommandTrustEnvelope;
  reason: string;
  parameters: AgentJsonObject;
  requestedBy: string;
  approvedBy?: string;
  idempotencyKey: string;
  createdAt: string;
  approvedAt?: string;
  queuedAt?: string;
  deliveredAt?: string;
  acknowledgedAt?: string;
  startedAt?: string;
  verificationStartedAt?: string;
  completedAt?: string;
  failedAt?: string;
  cancelledAt?: string;
  expiresAt: string;
  agentResult?: AgentJsonObject;
  failureReason?: string;
  verificationSummary?: string;
  verificationHash?: string;
  auditReference: string;
  version: number;
  updatedAt: string;
};

export type AgentCommandTimelineEvent = EntityScope & {
  id: string;
  commandId: string;
  agentId: string;
  previousState?: AgentCommandState;
  newState: AgentCommandState;
  actorType: "user" | "agent" | "system";
  actorId: string;
  reason: string;
  observedAt: string;
};

export type AgentRestartReconnectProof = {
  state: "pending" | "verified" | "unavailable";
  baselineRestartCount?: number;
  observedRestartCount?: number;
  heartbeatId?: string;
  observedAt?: string;
  statement: string;
};

export type AgentCommandCreateInput = {
  commandType: AgentCommandType;
  reason: string;
  parameters?: AgentJsonObject;
  idempotencyKey: string;
  expiresInMinutes?: number;
};

export type AgentCommandAcknowledgement = {
  schemaVersion: "1.0";
  state: "received" | "running" | "rejected";
  observedAt: string;
  reason?: string;
  version: number;
};

export type AgentCommandResult = {
  schemaVersion: "1.0";
  state: "completed" | "failed";
  startedAt: string;
  finishedAt: string;
  summary: string;
  details: AgentJsonObject;
  evidence: { integrityHash: string; observedAt: string };
  receipt: AgentCommandExecutionReceipt;
  version: number;
};

export type AgentEventBatchInput = {
  schemaVersion: "1.0";
  batchId: string;
  observedAt: string;
  events: unknown[];
};

export type AgentEventBatchOutcome = {
  eventId: string;
  transportSequence?: number;
  disposition: "accepted" | "duplicate" | "retryable_failure" | "permanent_rejection";
  code?: string;
  message?: string;
};

export type AgentEventBatchResult = {
  schemaVersion: "1.1";
  batchId: string;
  accepted: number;
  duplicates: number;
  rejected: number;
  retryable: number;
  outcomes: AgentEventBatchOutcome[];
  errors: Array<{ eventId?: string; code: string; message: string; disposition: "retry" | "reject" | "quarantine" }>;
  receivedAt: string;
};

export type AgentCommandTransition = {
  commandId: string;
  agentId: string;
  expectedVersion: number;
  next: AgentCommand;
  event: AgentCommandTimelineEvent;
};
export type AgentCommandResultCommit = {
  initial: AgentCommand;
  transitions: AgentCommandTransition[];
  audit: SecurityAuditEvent;
};
