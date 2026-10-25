import "server-only";
import { linuxProcessObservationIdentity } from "@/lib/agents/process-observation-identity";
import path from "node:path";
import { JsonFileStore } from "@/repositories/json-file-store";
import { telemetryLeaseDeadlineIso } from "@/domain/truth/telemetry-processing";
import { RepositoryError } from "@/repositories/repository-error";
import type { InsiderRiskRepository } from "@/repositories/insider-risk.repository";
import { DetectionEvidenceBindingError, detectionEvidencePersistenceDecision } from "@/lib/detection-evidence-binding";
import type { EntityScope } from "@/types/tenancy";
import type { DetectionEvidenceIngestionGroup } from "@/types/detection-evidence-integration";
import type {
  AuthSessionRecord,
  EvidenceRecord,
  ExplainableRiskAssessment,
  InsiderIncident,
  InsiderRiskStoreState,
  NormalizedTelemetryEvent,
  ResponseAction,
  RuleMatch,
  SecurityAuditEvent,
  TelemetryProcessingRecord,
} from "@/types/insider-risk";
import {
  emptyState,
  immutableEvent,
  removeSimulatedScenario,
  sameScope,
  stableJson,
} from "@/repositories/development-insider-risk.helpers";
export class DevelopmentInsiderRiskRepository implements InsiderRiskRepository {
  private readonly store = new JsonFileStore<InsiderRiskStoreState>(
    path.join(process.cwd(), ".data", "insider-risk-development.json"),
    emptyState,
  );
  async insertTelemetryEvent(event: NormalizedTelemetryEvent) {
    let created = false;
    const state = await this.store.update((current) => {
      const existing = current.telemetryEvents.find(
        (item) => item.eventId === event.eventId && item.tenantId === event.tenantId,
      );
      const processing = current.telemetryProcessing ?? [];
      const hasLedger = processing.some((item) => item.eventId === event.eventId && sameScope(item, event));
      const nextProcessing = hasLedger
        ? processing
        : [
            ...processing,
            {
              ...event,
              eventId: event.eventId,
              state: "pending" as const,
              attemptCount: 0,
              updatedAt: new Date().toISOString(),
            },
          ];
      if (existing) return { ...current, telemetryProcessing: nextProcessing };
      created = true;
      return { ...current, telemetryEvents: [...current.telemetryEvents, event], telemetryProcessing: nextProcessing };
    });
    return {
      created,
      event:
        state.telemetryEvents.find((item) => item.eventId === event.eventId && item.tenantId === event.tenantId) ??
        event,
    };
  }
  async listTelemetryEvents(scope: EntityScope, limit = 100) {
    const state = await this.store.read();
    return state.telemetryEvents
      .filter((item) => sameScope(item, scope))
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
      .slice(0, limit);
  }
  async listTelemetryEventsForDevice(
    scope: EntityScope,
    deviceId: string,
    query: Parameters<InsiderRiskRepository["listTelemetryEventsForDevice"]>[2],
  ) {
    const state = await this.store.read();
    const matches = state.telemetryEvents
      .filter(
        (item) => sameScope(item, scope) && item.deviceId === deviceId && query.eventTypes.includes(item.eventType),
      )
      .sort((left, right) => right.occurredAt.localeCompare(left.occurredAt) || right.eventId.localeCompare(left.eventId));
    const offset = (query.page - 1) * query.pageSize;
    return {
      events: matches.slice(offset, offset + query.pageSize),
      total: matches.length,
      page: query.page,
      pageSize: query.pageSize,
    };
  }
  async listCurrentProcessesForDevice(
    scope: EntityScope,
    deviceId: string,
    query: Parameters<InsiderRiskRepository["listCurrentProcessesForDevice"]>[2],
  ) {
    const state = await this.store.read();
    const latest = new Map<string, NormalizedTelemetryEvent>();
    for (const event of state.telemetryEvents
      .filter(
        (item) =>
          sameScope(item, scope) &&
          item.deviceId === deviceId &&
          ["process_start", "process_stop"].includes(item.eventType),
      )
      .sort((left, right) => right.occurredAt.localeCompare(left.occurredAt) || right.eventId.localeCompare(left.eventId))) {
      const linux = query.platform === "linux" ? linuxProcessObservationIdentity(event.metadata, event.process?.pid) : undefined;
      const key = query.platform === "linux" ? linux ? `${linux.bootIdentity}:${linux.pid}:${linux.startIdentity.value}` : undefined :
        event.process?.entityId ??
        event.entityIds?.process ??
        (event.process?.pid ? `pid:${event.process.pid}` : undefined);
      if (key && !latest.has(key)) latest.set(key, event);
    }
    const matches = [...latest.values()].filter((event) => event.eventType === "process_start");
    const offset = (query.page - 1) * query.pageSize;
    return {
      events: matches.slice(offset, offset + query.pageSize),
      total: matches.length,
      page: query.page,
      pageSize: query.pageSize,
    };
  }
  async getTelemetryEvent(scope: EntityScope, eventId: string) {
    const state = await this.store.read();
    return state.telemetryEvents.find((item) => item.eventId === eventId && sameScope(item, scope)) ?? null;
  }
  async persistDetectionEvidenceGroup(group: DetectionEvidenceIngestionGroup) {
    let outcome: "created" | "duplicate" = "created";
    let persisted = group.record;
    await this.store.update((current) => {
      const evidence = current.detectionEvidence ?? [];
      const existing =
        evidence.find((item) => item.evidenceId === group.record.evidenceId && sameScope(item, group.record)) ?? null;
      const decision = detectionEvidencePersistenceDecision(existing, group.record);
      const telemetryEvents = [...current.telemetryEvents];
      const telemetryProcessing = [...(current.telemetryProcessing ?? [])];
      let missingTransportMember = false;
      for (const event of [group.sourceEvent, group.evidenceEvent, group.alertEvent]) {
        const stored = telemetryEvents.find(
          (item) => item.eventId === event.eventId && item.tenantId === event.tenantId,
        );
        if (stored) {
          if (!sameScope(stored, event) || stableJson(immutableEvent(stored)) !== stableJson(immutableEvent(event))) {
            throw new DetectionEvidenceBindingError(
              "immutable_conflict",
              `Telemetry identity ${event.eventId} already exists with a different scope or immutable payload.`,
            );
          }
          continue;
        }
        missingTransportMember = true;
        telemetryEvents.push(event);
        telemetryProcessing.push({
          tenantId: event.tenantId,
          organizationId: event.organizationId,
          environmentId: event.environmentId,
          eventId: event.eventId,
          state: "processed",
          attemptCount: 1,
          processedAt: event.ingestedAt,
          updatedAt: event.ingestedAt,
        });
      }
      if (decision === "duplicate" && existing) {
        if (missingTransportMember) {
          throw new DetectionEvidenceBindingError(
            "immutable_conflict",
            "Existing evidence has an incomplete immutable transport group.",
          );
        }
        outcome = "duplicate";
        persisted = existing;
        return current;
      }
      return {
        ...current,
        telemetryEvents,
        telemetryProcessing,
        detectionEvidence: [...evidence, group.record],
      };
    });
    return { status: outcome, evidence: persisted };
  }
  async getDetectionEvidence(scope: EntityScope, evidenceId: string) {
    const state = await this.store.read();
    return (
      (state.detectionEvidence ?? []).find((item) => item.evidenceId === evidenceId && sameScope(item, scope)) ?? null
    );
  }
  async getDetectionEvidenceForAlert(scope: EntityScope, alertEventId: string) {
    const state = await this.store.read();
    return (
      (state.detectionEvidence ?? []).find((item) => item.alertEventId === alertEventId && sameScope(item, scope)) ??
      null
    );
  }
  async listDetectionEvidenceForAlerts(scope: EntityScope, alertEventIds: string[]) {
    if (!alertEventIds.length) return [];
    const requested = new Set(alertEventIds);
    const state = await this.store.read();
    return (state.detectionEvidence ?? []).filter((item) => requested.has(item.alertEventId) && sameScope(item, scope));
  }
  async getTelemetryProcessingState(scope: EntityScope, eventId: string) {
    const state = await this.store.read();
    return (state.telemetryProcessing ?? []).find((item) => item.eventId === eventId && sameScope(item, scope)) ?? null;
  }
  async claimTelemetryProcessing(scope: EntityScope, eventId: string, input: { token: string; leaseMs: number }) {
    let result: { acquired: boolean; record: TelemetryProcessingRecord } | null = null;
    await this.store.update((current) => {
      const processing = current.telemetryProcessing ?? [];
      const index = processing.findIndex((item) => item.eventId === eventId && sameScope(item, scope));
      if (index < 0) throw new Error(`Telemetry processing ledger is missing for event ${eventId}.`);
      const existing = processing[index]!;
      const leaseExpired =
        existing.state === "processing" &&
        (!existing.processingToken ||
          !existing.processingLeaseUntil ||
          new Date(existing.processingLeaseUntil).getTime() <= Date.now());
      const eligible = ["pending", "retryable_failure", "legacy_unknown"].includes(existing.state) || leaseExpired;
      if (!eligible) {
        result = { acquired: false, record: existing };
        return current;
      }
      const now = new Date().toISOString();
      const next: TelemetryProcessingRecord = {
        ...existing,
        state: "processing",
        attemptCount: existing.attemptCount + 1,
        lastAttemptAt: now,
        processingToken: input.token,
        processingLeaseUntil: telemetryLeaseDeadlineIso(input.leaseMs),
        lastErrorCode: undefined,
        lastErrorDetail: undefined,
        updatedAt: now,
      };
      const nextProcessing = [...processing];
      nextProcessing[index] = next;
      result = { acquired: true, record: next };
      return { ...current, telemetryProcessing: nextProcessing };
    });
    if (!result) throw new Error(`Telemetry processing claim failed for event ${eventId}.`);
    return result;
  }
  async renewTelemetryProcessingLease(scope: EntityScope, eventId: string, input: { token: string; leaseMs: number }) {
    let result: { renewed: boolean; record: TelemetryProcessingRecord } | null = null;
    await this.store.update((current) => {
      const processing = current.telemetryProcessing ?? [];
      const index = processing.findIndex((item) => item.eventId === eventId && sameScope(item, scope));
      if (index < 0) throw new Error(`Telemetry processing ledger is missing for event ${eventId}.`);
      const existing = processing[index]!;
      if (existing.state !== "processing" || existing.processingToken !== input.token) {
        result = { renewed: false, record: existing };
        return current;
      }
      const next: TelemetryProcessingRecord = {
        ...existing,
        processingLeaseUntil: telemetryLeaseDeadlineIso(input.leaseMs),
        updatedAt: new Date().toISOString(),
      };
      const nextProcessing = [...processing];
      nextProcessing[index] = next;
      result = { renewed: true, record: next };
      return { ...current, telemetryProcessing: nextProcessing };
    });
    if (!result) throw new Error(`Telemetry processing lease renewal failed for event ${eventId}.`);
    return result;
  }
  async markTelemetryProcessingSucceeded(
    scope: EntityScope,
    eventId: string,
    input: { token: string; processedAt: string },
  ) {
    return this.finishTelemetryProcessing(scope, eventId, input.token, "processed", input.processedAt);
  }
  async markTelemetryProcessingRetryableFailure(
    scope: EntityScope,
    eventId: string,
    input: { token: string; errorCode: string; errorDetail: string },
  ) {
    return this.finishTelemetryProcessing(scope, eventId, input.token, "retryable_failure", undefined, input);
  }
  private async finishTelemetryProcessing(
    scope: EntityScope,
    eventId: string,
    token: string,
    state: "processed" | "retryable_failure",
    processedAt?: string,
    error?: { errorCode: string; errorDetail: string },
  ) {
    let result: { updated: boolean; record: TelemetryProcessingRecord } | null = null;
    await this.store.update((current) => {
      const processing = current.telemetryProcessing ?? [];
      const index = processing.findIndex((item) => item.eventId === eventId && sameScope(item, scope));
      if (index < 0) throw new Error(`Telemetry processing ledger is missing for event ${eventId}.`);
      const existing = processing[index]!;
      if (existing.state !== "processing" || existing.processingToken !== token) {
        result = { updated: false, record: existing };
        return current;
      }
      const now = new Date().toISOString();
      const next: TelemetryProcessingRecord = {
        ...existing,
        state,
        processedAt: processedAt ?? existing.processedAt,
        processingToken: undefined,
        processingLeaseUntil: undefined,
        lastErrorCode: error?.errorCode,
        lastErrorDetail: error?.errorDetail,
        updatedAt: now,
      };
      const nextProcessing = [...processing];
      nextProcessing[index] = next;
      result = { updated: true, record: next };
      return { ...current, telemetryProcessing: nextProcessing };
    });
    if (!result) throw new Error(`Telemetry processing finalization failed for event ${eventId}.`);
    return result;
  }
  async createDetection(detection: RuleMatch) {
    await this.store.update((current) => ({
      ...current,
      detections: current.detections.some((item) => item.id === detection.id)
        ? current.detections
        : [...current.detections, detection],
    }));
    return detection;
  }
  async createRiskAssessment(assessment: ExplainableRiskAssessment) {
    await this.store.update((current) => ({
      ...current,
      riskAssessments: current.riskAssessments.some((item) => item.id === assessment.id)
        ? current.riskAssessments
        : [...current.riskAssessments, assessment],
    }));
    return assessment;
  }
  async createIncident(incident: InsiderIncident) {
    await this.store.update((current) => ({
      ...current,
      incidents: current.incidents.some((item) => item.id === incident.id)
        ? current.incidents
        : [...current.incidents, incident],
    }));
    return incident;
  }
  async listIncidents(scope: EntityScope) {
    const state = await this.store.read();
    return state.incidents
      .filter((item) => sameScope(item, scope))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  async getIncident(scope: EntityScope, incidentId: string) {
    const state = await this.store.read();
    return state.incidents.find((item) => item.id === incidentId && sameScope(item, scope)) ?? null;
  }
  async createEvidence(evidence: EvidenceRecord) {
    await this.store.update((current) => ({
      ...current,
      evidence: current.evidence.some((item) => item.id === evidence.id)
        ? current.evidence
        : [...current.evidence, evidence],
    }));
    return evidence;
  }
  async listEvidence(scope: EntityScope, incidentId: string) {
    const state = await this.store.read();
    return state.evidence.filter((item) => item.incidentId === incidentId && sameScope(item, scope));
  }
  async createResponseAction(action: ResponseAction) {
    await this.store.update((current) => ({
      ...current,
      responseActions: current.responseActions.some((item) => item.id === action.id)
        ? current.responseActions
        : [...current.responseActions, action],
    }));
    return action;
  }
  async getResponseAction(scope: EntityScope, actionId: string) {
    const state = await this.store.read();
    return state.responseActions.find((item) => item.id === actionId && sameScope(item, scope)) ?? null;
  }
  async listResponseActions(scope: EntityScope, incidentId: string) {
    const state = await this.store.read();
    return state.responseActions
      .filter((item) => item.incidentId === incidentId && sameScope(item, scope))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  async updateResponseAction(
    scope: EntityScope,
    actionId: string,
    expectedVersion: number,
    update: (current: ResponseAction) => ResponseAction,
  ) {
    let result: ResponseAction | null = null;
    await this.store.update((current) => {
      const index = current.responseActions.findIndex((item) => item.id === actionId && sameScope(item, scope));
      if (index < 0) {
        throw new RepositoryError("REQUEST_ALREADY_EXISTS", "Response action not found.");
      }
      const existing = current.responseActions[index]!;
      if (existing.version !== expectedVersion) {
        throw new RepositoryError("VERSION_CONFLICT", "The response action changed while it was being reviewed.", {
          currentVersion: existing.version,
        });
      }
      const next = update(existing);
      result = next;
      const responseActions = [...current.responseActions];
      responseActions[index] = next;
      return { ...current, responseActions };
    });
    if (!result) {
      throw new RepositoryError("REQUEST_ALREADY_EXISTS", "Response action not found.");
    }
    return result;
  }
  async createAuditEvent(event: SecurityAuditEvent) {
    await this.store.update((current) => ({
      ...current,
      auditEvents: current.auditEvents.some((item) => item.id === event.id)
        ? current.auditEvents
        : [...current.auditEvents, event],
    }));
    return event;
  }
  async createSession(session: AuthSessionRecord) {
    await this.store.update((current) => ({
      ...current,
      sessions: [...current.sessions.filter((item) => item.id !== session.id), session],
    }));
    return session;
  }
  async getSessionByTokenHash(tokenHash: string) {
    const state = await this.store.read();
    return state.sessions.find((item) => item.tokenHash === tokenHash) ?? null;
  }
  async touchSession(
    tokenHash: string,
    input: { lastSeenAt: string; idleExpiresAt: string; user: AuthSessionRecord["user"]; authzVersion: number },
  ) {
    await this.store.update((current) => ({
      ...current,
      sessions: current.sessions.map((item) => (item.tokenHash === tokenHash ? { ...item, ...input } : item)),
    }));
  }
  async revokeSession(tokenHash: string, revokedAt: string, revokedBy?: string, revocationReason?: string) {
    await this.store.update((current) => ({
      ...current,
      sessions: current.sessions.map((item) =>
        item.tokenHash === tokenHash ? { ...item, revokedAt, revokedBy, revocationReason } : item,
      ),
    }));
  }
  async resetSimulatedData(scope: EntityScope, scenarioId?: string) {
    await this.store.update((current) => removeSimulatedScenario(current, scope, scenarioId));
  }
}
