import { createHash, randomUUID } from "node:crypto";

import { TELEMETRY_PROCESSING_LEASE_MS, runRecoverableTelemetryProcessing, telemetryNeedsProcessing } from "@/domain/truth/telemetry-processing";
import { getInsiderRiskRepository } from "@/repositories/insider-risk.repository.factory";
import { createIncidentFromEvent } from "@/services/insider-risk/incident-orchestrator";
import { calculateExplainableRisk } from "@/services/insider-risk/risk-engine";
import { evaluateDeterministicRules } from "@/services/insider-risk/rule-engine";
import { recordSecurityAuditEvent } from "@/services/insider-risk/audit.service";
import { evaluateFilePoliciesForTelemetry } from "@/services/file-policy.service";
import type { EntityScope } from "@/types/tenancy";
import type { NormalizedTelemetryEvent } from "@/types/insider-risk";

function hashSensitivePath(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export function minimizeTelemetry(
  input: Omit<NormalizedTelemetryEvent, "ingestedAt">,
): NormalizedTelemetryEvent {
  return {
    ...input,
    ingestedAt: new Date().toISOString(),
    file: input.file
      ? {
          ...input.file,
          name: input.privacyClassification === "restricted"
            ? input.file.extension ? `restricted-file.${input.file.extension}` : "restricted-file"
            : input.file.name,
          pathHash: input.file.pathHash ?? (input.file.name ? hashSensitivePath(input.file.name) : undefined),
        }
      : undefined,
    metadata: Object.fromEntries(
      Object.entries(input.metadata).filter(([key]) =>
        !["rawFileContent", "messageContent", "keystrokes", "screenContent"].includes(key)),
    ),
  };
}

async function processStoredTelemetryEvent(
  event: NormalizedTelemetryEvent,
  actorId: string,
  auditType: "telemetry.ingested" | "telemetry.processing_recovered",
  duplicateTransportDelivery: boolean,
) {
  const repository = getInsiderRiskRepository();
  const processingToken = `telemetry_${randomUUID().replaceAll("-", "")}`;
  return runRecoverableTelemetryProcessing({
    claimProcessing: () => repository.claimTelemetryProcessing(
      event, event.eventId, { token: processingToken, leaseMs: TELEMETRY_PROCESSING_LEASE_MS },
    ).then((claim) => claim.acquired),
    renewProcessing: () => repository.renewTelemetryProcessingLease(
      event, event.eventId, {
        token: processingToken,
        leaseMs: TELEMETRY_PROCESSING_LEASE_MS,
      },
    ).then((renewal) => renewal.renewed),
    evaluateDetections: () => evaluateDeterministicRules(event),
    persistDetection: (detection) => repository.createDetection(detection),
    calculateRisk: (detections) => calculateExplainableRisk(event, detections),
    persistRisk: (riskAssessment) => repository.createRiskAssessment(riskAssessment),
    createIncident: (detections, riskAssessment) => createIncidentFromEvent(event, detections, riskAssessment),
    auditSuccess: async (detections, _riskAssessment, incident) => {
      const filePolicyMatches = await evaluateFilePoliciesForTelemetry({
        tenantId: event.tenantId,
        organizationId: event.organizationId,
        environmentId: event.environmentId,
        agentId: actorId,
        deviceId: event.deviceId ?? "unknown-device",
      }, event);
      await recordSecurityAuditEvent({
        ...event,
        type: auditType,
        actorId,
        actorType: "collector",
        targetId: event.eventId,
        correlationId: event.correlationId,
        outcome: "success",
        idempotencyKey: `telemetry-processing:${event.tenantId}:${event.eventId}`,
        details: {
          eventType: event.eventType,
          detections: detections.length,
          incidentCreated: Boolean(incident),
          truthState: event.truthState,
          duplicateTransportDelivery,
          filePolicyMatches,
        },
      });
    },
    markProcessed: () => repository.markTelemetryProcessingSucceeded(
      event, event.eventId, { token: processingToken, processedAt: new Date().toISOString() },
    ).then((result) => result.updated),
    markRetryableFailure: async (cause) => {
      const detail = cause instanceof Error ? cause.message.slice(0, 2000) : "Downstream telemetry processing failed.";
      return repository.markTelemetryProcessingRetryableFailure(event, event.eventId, {
        token: processingToken,
        errorCode: "DOWNSTREAM_PROCESSING_FAILED",
        errorDetail: detail,
      }).then((result) => result.updated);
    },
  });
}

function emptyProcessingResult(event: NormalizedTelemetryEvent) {
  return { duplicate: true, event, detections: [], riskAssessment: null, incident: null };
}

export async function recoverTelemetryEvent(
  scope: EntityScope,
  eventId: string,
  actorId = "system:telemetry-recovery",
) {
  const repository = getInsiderRiskRepository();
  const event = await repository.getTelemetryEvent(scope, eventId);
  if (!event) throw new Error(`Telemetry recovery event ${eventId} is missing in the scoped event store.`);
  const processing = await repository.getTelemetryProcessingState(scope, eventId);
  if (!processing) throw new Error(`Telemetry recovery ledger ${eventId} is missing.`);
  if (!telemetryNeedsProcessing(processing.state)) return { ...emptyProcessingResult(event), recovered: false };
  const processed = await processStoredTelemetryEvent(event, actorId, "telemetry.processing_recovered", true);
  if (!processed.owned) return { ...emptyProcessingResult(event), recovered: false, processingDeferred: true };
  return {
    duplicate: true,
    event,
    detections: processed.detections,
    riskAssessment: processed.risk,
    incident: processed.incident,
    recovered: true,
    processingDeferred: false,
  };
}

export async function ingestTelemetryEvent(
  input: Omit<NormalizedTelemetryEvent, "ingestedAt">,
  actorId: string,
) {
  const repository = getInsiderRiskRepository();
  const candidate = minimizeTelemetry(input);
  const inserted = await repository.insertTelemetryEvent(candidate);
  const event = inserted.event;
  const processing = await repository.getTelemetryProcessingState(event, event.eventId);

  if (!telemetryNeedsProcessing(processing?.state)) {
    await recordSecurityAuditEvent({
      ...event,
      type: "telemetry.duplicate_ignored",
      actorId,
      actorType: "collector",
      targetId: event.eventId,
      correlationId: event.correlationId,
      outcome: "success",
      details: { eventType: event.eventType, processingState: processing?.state ?? "unknown" },
    });
    return emptyProcessingResult(event);
  }

  const processed = await processStoredTelemetryEvent(
    event,
    actorId,
    inserted.created ? "telemetry.ingested" : "telemetry.processing_recovered",
    !inserted.created,
  );
  if (!processed.owned) return { ...emptyProcessingResult(event), processingDeferred: true };
  return {
    duplicate: !inserted.created,
    event,
    detections: processed.detections,
    riskAssessment: processed.risk,
    incident: processed.incident,
    processingDeferred: false,
  };
}
