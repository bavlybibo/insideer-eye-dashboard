import type { EntityScope } from "@/types/tenancy";
import type { DetectionEvidenceV1 } from "@/types/detection-evidence";
import type { SessionUser } from "@/types/user";
import type { TelemetryProcessingRecord } from "@/types/telemetry-processing";
import { sessionPresenceEventTypes } from "@/types/session-presence-events";
export type { TelemetryProcessingRecord, TelemetryProcessingState } from "@/types/telemetry-processing";

export const telemetryEventTypes = [
  "agent_heartbeat",
  "user_login",
  "failed_login",
  ...sessionPresenceEventTypes,
  "privileged_access",
  "process_start",
  "process_stop",
  "network_connection",
  "network_listener",
  "dns_request",
  "registry_persistence_change",
  "usb_connected",
  "usb_removed",
  "file_created",
  "file_copied",
  "file_moved",
  "file_deleted",
  "file_uploaded",
  "bulk_directory_copy",
  "alert_raised",
  "detection_evidence",
  "policy_violation",
  "agent_stopped",
  "agent_tampering",
  "agent_tamper_detected",
  "ai_application_access",
  "sensitive_data_guard_activity",
  "application_usage",
  "foreground_application_changed",
  "clipboard_activity",
  "cloud_application_access",
  "response_command_result",
  "queue_integrity_warning",
  "usb_device_policy_blocked",
] as const;

export type TelemetryEventType = (typeof telemetryEventTypes)[number];
export type TelemetrySeverity = "informational" | "low" | "medium" | "high" | "critical";
export type PrivacyClassification = "operational" | "personal" | "sensitive" | "restricted";
export type DataTruthState = "provider_observed" | "simulated" | "delayed" | "partial";

export type FileTelemetry = {
  name?: string;
  extension?: string;
  pathHash?: string;
  sha256?: string;
  classification?: "public" | "internal" | "confidential" | "restricted";
  sizeBytes?: number;
};

export type DestinationTelemetry = {
  domain?: string;
  ip?: string;
  localIp?: string;
  localPort?: number;
  remotePort?: number;
  protocol?: "tcp" | "udp" | string;
  direction?: "inbound" | "outbound" | "listener" | string;
  addressScope?: "loopback" | "private" | "link_local" | "public" | string;
  category?: string;
  approved?: boolean;
};

export type ProcessTelemetry = {
  entityId?: string;
  parentEntityId?: string;
  processInstanceKey?: string;
  parentPid?: number;
  startedAtEpochSeconds?: number;
  name?: string;
  pid?: number;
  pathHash?: string;
  sha256?: string;
  parentName?: string;
  commandCategory?: string;
  privileged?: boolean;
  signatureStatus?: string;
  publisher?: string;
  userSidHash?: string;
  sessionId?: number;
  foreground?: boolean;
};

export type UsbTelemetry = {
  deviceIdHash?: string;
  vendor?: string;
  product?: string;
  serialHash?: string;
  mountHash?: string;
  deviceClass?: string;
  isStorage?: boolean;
  approved?: boolean;
};

export type TelemetryJsonPrimitive = string | number | boolean | null;
export type TelemetryJsonValue = TelemetryJsonPrimitive | TelemetryJsonValue[] | { [key: string]: TelemetryJsonValue };

export type NormalizedEventDescriptor = {
  category: string;
  action: string;
  outcome: string;
  kind: string;
  producer: string;
  dataset: string;
};

export type TelemetryEntityIds = {
  device?: string;
  user?: string;
  process?: string;
  parentProcess?: string;
  file?: string;
  destination?: string;
  removableDevice?: string;
};

export type TelemetryCausality = {
  id: string;
  rootProcessEntityId?: string;
  parentEventId?: string;
  depth: number;
  signalCount: number;
  distinctCategories: number;
};

export type MitreTelemetryMapping = {
  techniqueId: string;
  techniqueName: string;
  tacticId: string;
  tacticName: string;
  confidence: number;
  evidenceBasis: string;
};

export type NormalizedTelemetryEvent = EntityScope & {
  agentSessionId?: string;
  sourceSequenceNumber?: number;
  observedMonotonicMs?: number;
  transportSequence?: number;
  deliveryPriority?: "P0" | "P1" | "P2" | "P3";
  eventId: string;
  schemaVersion: "1.0" | "1.1" | "2.0";
  userId?: string;
  deviceId?: string;
  occurredAt: string;
  ingestedAt: string;
  source: string;
  eventType: TelemetryEventType;
  severity: TelemetrySeverity;
  privacyClassification: PrivacyClassification;
  truthState: DataTruthState;
  correlationId: string;
  confidence: number;
  normalized?: NormalizedEventDescriptor;
  entityIds?: TelemetryEntityIds;
  causality?: TelemetryCausality;
  mitre?: MitreTelemetryMapping[];
  process?: ProcessTelemetry;
  file?: FileTelemetry;
  destination?: DestinationTelemetry;
  usb?: UsbTelemetry;
  dataVolumeBytes?: number;
  policyId?: string;
  simulatedScenarioId?: string;
  detectionEvidence?: DetectionEvidenceV1;
  metadata: Record<string, TelemetryJsonValue>;
};

export type RuleMatch = EntityScope & {
  id: string;
  eventId: string;
  ruleId: string;
  ruleVersion: number;
  title: string;
  severity: Exclude<TelemetrySeverity, "informational">;
  matchedConditions: string[];
  explanation: string;
  requiredEvidence: string[];
  riskContribution: number;
  dataCompleteness: number;
  evaluatedAt: string;
  simulated: boolean;
};

export type RiskFactor = {
  id: string;
  label: string;
  contribution: number;
  direction: "increase" | "decrease";
  explanation: string;
  sourceIds: string[];
};

export type ExplainableRiskAssessment = EntityScope & {
  id: string;
  subjectType: "user" | "device" | "incident";
  subjectId: string;
  score: number;
  previousScore?: number;
  calculatedAt: string;
  calculationVersion: "risk-v1";
  dataCompleteness: number;
  confidence: number;
  factors: RiskFactor[];
  limitations: string[];
  eventIds: string[];
};

export type InsiderIncidentDisposition =
  | "confirmed_policy_violation"
  | "expected_administrative_activity"
  | "benign_anomaly"
  | "false_positive"
  | "insufficient_evidence"
  | "escalated"
  | "monitoring_required";

export type InsiderIncident = EntityScope & {
  id: string;
  title: string;
  summary: string;
  status: "new" | "investigating" | "contained" | "monitoring" | "resolved";
  severity: "low" | "medium" | "high" | "critical";
  category: "data_protection" | "identity" | "endpoint" | "policy";
  createdAt: string;
  updatedAt: string;
  ownerId?: string;
  relatedUserId?: string;
  relatedDeviceId?: string;
  detectionIds: string[];
  eventIds: string[];
  evidenceIds: string[];
  riskAssessmentId: string;
  evidenceCompleteness: number;
  source: string;
  truthState: DataTruthState;
  disposition?: InsiderIncidentDisposition;
  version: number;
};

export type EvidenceRecord = EntityScope & {
  id: string;
  incidentId: string;
  eventId: string;
  type: "telemetry_event" | "rule_match" | "risk_assessment" | "provider_result";
  title: string;
  summary: string;
  source: string;
  observedAt: string;
  collectedAt: string;
  integrityHash: string;
  confidence: number;
  privacyClassification: PrivacyClassification;
  truthState: DataTruthState;
};

export const responseActionTypes = [
  "revoke_user_sessions",
  "isolate_device",
  "terminate_process",
  "block_domain",
  "restrict_usb",
  "disable_account",
  "quarantine_file",
  "increase_monitoring",
  "request_manager_review",
] as const;

export type ResponseActionType = (typeof responseActionTypes)[number];

export const responseActionStates = [
  "draft",
  "requested",
  "pending_approval",
  "approved",
  "rejected",
  "sent",
  "acknowledged",
  "executed",
  "failed",
  "verification_pending",
  "verified",
  "rolled_back",
] as const;

export type ResponseActionState = (typeof responseActionStates)[number];

export type ResponseActionStateHistoryEntry = {
  state: ResponseActionState;
  occurredAt: string;
  actor: string;
  source: "user" | "provider" | "system";
  detail?: string;
};

export type ResponseAction = EntityScope & {
  id: string;
  incidentId: string;
  type: ResponseActionType;
  state: ResponseActionState;
  requestedBy: Pick<SessionUser, "id" | "name" | "email" | "role">;
  approvedBy?: Pick<SessionUser, "id" | "name" | "email" | "role">;
  reason: string;
  target: { type: "user" | "device" | "domain" | "process" | "file"; id: string };
  provider: string;
  commandId?: string;
  requestedAt: string;
  updatedAt: string;
  acknowledgement?: string;
  executionResult?: string;
  verificationEvidenceIds: string[];
  failureReason?: string;
  rollbackInformation?: string;
  stateHistory?: ResponseActionStateHistoryEntry[];
  version: number;
};

export type SecurityAuditEvent = EntityScope & {
  id: string;
  type: string;
  actorId?: string;
  actorType: "user" | "collector" | "system" | "provider";
  targetId?: string;
  correlationId: string;
  occurredAt: string;
  outcome: "success" | "failure" | "pending";
  details: Record<string, TelemetryJsonValue>;
};

export type AuthSessionRecord = EntityScope & {
  id: string;
  tokenHash: string;
  user: SessionUser;
  createdAt: string;
  expiresAt: string;
  idleExpiresAt: string;
  idleTimeoutSeconds: number;
  lastSeenAt: string;
  authzVersion: number;
  targetPrincipalId?: string;
  targetMembershipId?: string;
  targetAuthorityRevision?: number;
  targetAuthorityStaleAt?: string;
  targetAuthorityStaleReason?: string;
  authenticationMethod: "oidc" | "break_glass" | "local";
  authenticatedAt: string;
  authenticationAmr: string[];
  authenticationAcr?: string;
  mfaAuthenticated: boolean;
  authTimeVerified: boolean;
  stepUpPurpose?: import("@/types/auth").StepUpPurpose;
  revokedAt?: string;
  revokedBy?: string;
  revocationReason?: string;
  rotationReason?: string;
};

export type InsiderRiskStoreState = {
  telemetryEvents: NormalizedTelemetryEvent[];
  telemetryProcessing: TelemetryProcessingRecord[];
  detections: RuleMatch[];
  riskAssessments: ExplainableRiskAssessment[];
  incidents: InsiderIncident[];
  evidence: EvidenceRecord[];
  responseActions: ResponseAction[];
  auditEvents: SecurityAuditEvent[];
  sessions: AuthSessionRecord[];
  detectionEvidence?: import("@/types/detection-evidence").DetectionEvidenceRecord[];
};
