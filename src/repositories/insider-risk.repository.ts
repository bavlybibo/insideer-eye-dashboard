import type { EntityScope } from "@/types/tenancy";
import type { DetectionEvidenceIngestionGroup } from "@/types/detection-evidence-integration";
import type { DetectionEvidencePersistenceResult, DetectionEvidenceRecord } from "@/types/detection-evidence";
import type {
  AuthSessionRecord,
  EvidenceRecord,
  ExplainableRiskAssessment,
  InsiderIncident,
  NormalizedTelemetryEvent,
  ResponseAction,
  RuleMatch,
  SecurityAuditEvent,
  TelemetryProcessingRecord,
} from "@/types/insider-risk";

export type DeviceTelemetryPageQuery = {
  eventTypes: string[];
  page: number;
  pageSize: number;
};

export type DeviceTelemetryPage = {
  events: NormalizedTelemetryEvent[];
  total: number;
  page: number;
  pageSize: number;
};

export interface InsiderRiskRepository {
  insertTelemetryEvent(event: NormalizedTelemetryEvent): Promise<{ created: boolean; event: NormalizedTelemetryEvent }>;
  getLatestDeviceTelemetryEvent(scope: EntityScope, deviceId: string): Promise<NormalizedTelemetryEvent | null>;
  listTelemetryEvents(scope: EntityScope, limit?: number): Promise<NormalizedTelemetryEvent[]>;
  listTelemetryEventsForDevice(
    scope: EntityScope,
    deviceId: string,
    query: DeviceTelemetryPageQuery,
  ): Promise<DeviceTelemetryPage>;
  listCurrentProcessesForDevice(
    scope: EntityScope,
    deviceId: string,
    query: Pick<DeviceTelemetryPageQuery, "page" | "pageSize">,
  ): Promise<DeviceTelemetryPage>;
  getTelemetryEvent(scope: EntityScope, eventId: string): Promise<NormalizedTelemetryEvent | null>;
  persistDetectionEvidenceGroup(group: DetectionEvidenceIngestionGroup): Promise<DetectionEvidencePersistenceResult>;
  getDetectionEvidence(scope: EntityScope, evidenceId: string): Promise<DetectionEvidenceRecord | null>;
  getDetectionEvidenceForAlert(scope: EntityScope, alertEventId: string): Promise<DetectionEvidenceRecord | null>;
  listDetectionEvidenceForAlerts(scope: EntityScope, alertEventIds: string[]): Promise<DetectionEvidenceRecord[]>;
  getTelemetryProcessingState(scope: EntityScope, eventId: string): Promise<TelemetryProcessingRecord | null>;
  claimTelemetryProcessing(
    scope: EntityScope,
    eventId: string,
    input: { token: string; leaseMs: number },
  ): Promise<{ acquired: boolean; record: TelemetryProcessingRecord }>;
  renewTelemetryProcessingLease(
    scope: EntityScope,
    eventId: string,
    input: { token: string; leaseMs: number },
  ): Promise<{ renewed: boolean; record: TelemetryProcessingRecord }>;
  markTelemetryProcessingSucceeded(
    scope: EntityScope,
    eventId: string,
    input: { token: string; processedAt: string },
  ): Promise<{ updated: boolean; record: TelemetryProcessingRecord }>;
  markTelemetryProcessingRetryableFailure(
    scope: EntityScope,
    eventId: string,
    input: { token: string; errorCode: string; errorDetail: string },
  ): Promise<{ updated: boolean; record: TelemetryProcessingRecord }>;
  createDetection(detection: RuleMatch): Promise<RuleMatch>;
  createRiskAssessment(assessment: ExplainableRiskAssessment): Promise<ExplainableRiskAssessment>;
  createIncident(incident: InsiderIncident): Promise<InsiderIncident>;
  listIncidents(scope: EntityScope): Promise<InsiderIncident[]>;
  getIncident(scope: EntityScope, incidentId: string): Promise<InsiderIncident | null>;
  createEvidence(evidence: EvidenceRecord): Promise<EvidenceRecord>;
  listEvidence(scope: EntityScope, incidentId: string): Promise<EvidenceRecord[]>;
  createResponseAction(action: ResponseAction): Promise<ResponseAction>;
  getResponseAction(scope: EntityScope, actionId: string): Promise<ResponseAction | null>;
  listResponseActions(scope: EntityScope, incidentId: string): Promise<ResponseAction[]>;
  updateResponseAction(
    scope: EntityScope,
    actionId: string,
    expectedVersion: number,
    update: (current: ResponseAction) => ResponseAction,
  ): Promise<ResponseAction>;
  createAuditEvent(event: SecurityAuditEvent): Promise<SecurityAuditEvent>;
  createSession(session: AuthSessionRecord): Promise<AuthSessionRecord>;
  getSessionByTokenHash(tokenHash: string): Promise<AuthSessionRecord | null>;
  touchSession(
    tokenHash: string,
    input: { lastSeenAt: string; idleExpiresAt: string; user: AuthSessionRecord["user"]; authzVersion: number },
  ): Promise<void>;
  revokeSession(tokenHash: string, revokedAt: string, revokedBy?: string, revocationReason?: string): Promise<void>;
  resetSimulatedData(scope: EntityScope, scenarioId?: string): Promise<void>;
}
