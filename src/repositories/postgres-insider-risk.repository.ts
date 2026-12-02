import "server-only";

import type { Sql } from "postgres";

import type { InsiderRiskRepository } from "@/repositories/insider-risk.repository";
import {
  createEvidence,
  createIncident,
  createResponseAction,
  getIncident,
  getResponseAction,
  listEvidence,
  listIncidents,
  listResponseActions,
  updateResponseAction,
} from "@/repositories/postgres-insider-risk/incident-store";
import { resetSimulatedData } from "@/repositories/postgres-insider-risk/reset-store";
import {
  getDetectionEvidence,
  getDetectionEvidenceForAlert,
  listDetectionEvidenceForAlerts,
  persistDetectionEvidenceGroup,
} from "@/repositories/postgres-insider-risk/detection-evidence-store";
import {
  createAuditEvent,
  createSession,
  getSessionByTokenHash,
  touchSession,
  revokeSession,
} from "@/repositories/postgres-insider-risk/session-store";
import {
  claimTelemetryProcessing,
  getTelemetryProcessingState,
  markTelemetryProcessingRetryableFailure,
  markTelemetryProcessingSucceeded,
  renewTelemetryProcessingLease,
} from "@/repositories/postgres-insider-risk/telemetry-processing-store";
import {
  createDetection,
  createRiskAssessment,
  getTelemetryEvent,
  getLatestDeviceTelemetryEvent,
  insertTelemetryEvent,
  listCurrentProcessesForDevice,
  listTelemetryEvents,
  listTelemetryEventsForDevice,
} from "@/repositories/postgres-insider-risk/telemetry-store";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import type { EntityScope } from "@/types/tenancy";
import type { DetectionEvidenceIngestionGroup } from "@/types/detection-evidence-integration";
import type {
  AuthSessionRecord,
  EvidenceRecord,
  ExplainableRiskAssessment,
  InsiderIncident,
  NormalizedTelemetryEvent,
  ResponseAction,
  RuleMatch,
  SecurityAuditEvent,
} from "@/types/insider-risk";

export {
  getPostgresClient,
  getPostgresReadClient,
  getPostgresSchedulerClient,
  getPostgresProviderAdminClient,
} from "@/repositories/postgres-insider-risk/client";

export class PostgresInsiderRiskRepository implements InsiderRiskRepository {
  constructor(private readonly sql: Sql) {}

  insertTelemetryEvent(event: NormalizedTelemetryEvent) {
    return withRlsScope(this.sql, event, (tx) => insertTelemetryEvent(tx, event));
  }

  getLatestDeviceTelemetryEvent(scope: EntityScope, deviceId: string) {
    return withRlsScope(this.sql, scope, (tx) => getLatestDeviceTelemetryEvent(tx, scope, deviceId));
  }

  listTelemetryEvents(scope: EntityScope, limit?: number) {
    return withRlsScope(this.sql, scope, (tx) => listTelemetryEvents(tx, scope, limit));
  }

  listTelemetryEventsForDevice(
    scope: EntityScope,
    deviceId: string,
    query: Parameters<InsiderRiskRepository["listTelemetryEventsForDevice"]>[2],
  ) {
    return withRlsScope(this.sql, scope, (tx) => listTelemetryEventsForDevice(tx, scope, deviceId, query));
  }

  listCurrentProcessesForDevice(
    scope: EntityScope,
    deviceId: string,
    query: Parameters<InsiderRiskRepository["listCurrentProcessesForDevice"]>[2],
  ) {
    return withRlsScope(this.sql, scope, (tx) => listCurrentProcessesForDevice(tx, scope, deviceId, query));
  }

  getTelemetryEvent(scope: EntityScope, eventId: string) {
    return withRlsScope(this.sql, scope, (tx) => getTelemetryEvent(tx, scope, eventId));
  }

  persistDetectionEvidenceGroup(group: DetectionEvidenceIngestionGroup) {
    return withRlsScope(this.sql, group.record, (tx) => persistDetectionEvidenceGroup(tx, group));
  }

  getDetectionEvidence(scope: EntityScope, evidenceId: string) {
    return withRlsScope(this.sql, scope, (tx) => getDetectionEvidence(tx, scope, evidenceId));
  }

  getDetectionEvidenceForAlert(scope: EntityScope, alertEventId: string) {
    return withRlsScope(this.sql, scope, (tx) => getDetectionEvidenceForAlert(tx, scope, alertEventId));
  }

  listDetectionEvidenceForAlerts(scope: EntityScope, alertEventIds: string[]) {
    return withRlsScope(this.sql, scope, (tx) => listDetectionEvidenceForAlerts(tx, scope, alertEventIds));
  }

  getTelemetryProcessingState(scope: EntityScope, eventId: string) {
    return withRlsScope(this.sql, scope, (tx) => getTelemetryProcessingState(tx, scope, eventId));
  }

  claimTelemetryProcessing(scope: EntityScope, eventId: string, input: { token: string; leaseMs: number }) {
    return withRlsScope(this.sql, scope, (tx) => claimTelemetryProcessing(tx, scope, eventId, input));
  }

  renewTelemetryProcessingLease(scope: EntityScope, eventId: string, input: { token: string; leaseMs: number }) {
    return withRlsScope(this.sql, scope, (tx) => renewTelemetryProcessingLease(tx, scope, eventId, input));
  }

  markTelemetryProcessingSucceeded(scope: EntityScope, eventId: string, input: { token: string; processedAt: string }) {
    return withRlsScope(this.sql, scope, (tx) => markTelemetryProcessingSucceeded(tx, scope, eventId, input));
  }

  markTelemetryProcessingRetryableFailure(
    scope: EntityScope,
    eventId: string,
    input: { token: string; errorCode: string; errorDetail: string },
  ) {
    return withRlsScope(this.sql, scope, (tx) => markTelemetryProcessingRetryableFailure(tx, scope, eventId, input));
  }

  createDetection(detection: RuleMatch) {
    return withRlsScope(this.sql, detection, (tx) => createDetection(tx, detection));
  }

  createRiskAssessment(assessment: ExplainableRiskAssessment) {
    return withRlsScope(this.sql, assessment, (tx) => createRiskAssessment(tx, assessment));
  }

  createIncident(incident: InsiderIncident) {
    return withRlsScope(this.sql, incident, (tx) => createIncident(tx, incident));
  }

  listIncidents(scope: EntityScope) {
    return withRlsScope(this.sql, scope, (tx) => listIncidents(tx, scope));
  }

  getIncident(scope: EntityScope, incidentId: string) {
    return withRlsScope(this.sql, scope, (tx) => getIncident(tx, scope, incidentId));
  }

  createEvidence(evidence: EvidenceRecord) {
    return withRlsScope(this.sql, evidence, (tx) => createEvidence(tx, evidence));
  }

  listEvidence(scope: EntityScope, incidentId: string) {
    return withRlsScope(this.sql, scope, (tx) => listEvidence(tx, scope, incidentId));
  }

  createResponseAction(action: ResponseAction) {
    return withRlsScope(this.sql, action, (tx) => createResponseAction(tx, action));
  }

  getResponseAction(scope: EntityScope, actionId: string) {
    return withRlsScope(this.sql, scope, (tx) => getResponseAction(tx, scope, actionId));
  }

  listResponseActions(scope: EntityScope, incidentId: string) {
    return withRlsScope(this.sql, scope, (tx) => listResponseActions(tx, scope, incidentId));
  }

  updateResponseAction(
    scope: EntityScope,
    actionId: string,
    expectedVersion: number,
    update: (current: ResponseAction) => ResponseAction,
  ) {
    return withRlsScope(this.sql, scope, (tx) => updateResponseAction(tx, scope, actionId, expectedVersion, update));
  }

  createAuditEvent(event: SecurityAuditEvent) {
    return createAuditEvent(this.sql, event);
  }

  createSession(session: AuthSessionRecord) {
    return createSession(this.sql, session);
  }

  getSessionByTokenHash(tokenHash: string) {
    return getSessionByTokenHash(this.sql, tokenHash);
  }

  touchSession(
    tokenHash: string,
    input: { lastSeenAt: string; idleExpiresAt: string; user: AuthSessionRecord["user"]; authzVersion: number },
  ) {
    return touchSession(this.sql, tokenHash, input);
  }

  revokeSession(tokenHash: string, revokedAt: string, revokedBy?: string, revocationReason?: string) {
    return revokeSession(this.sql, tokenHash, revokedAt, revokedBy, revocationReason);
  }

  resetSimulatedData(scope: EntityScope, scenarioId?: string) {
    return withRlsScope(this.sql, scope, (tx) => resetSimulatedData(tx, scope, scenarioId));
  }
}
