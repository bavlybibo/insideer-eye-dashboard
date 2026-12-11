import "server-only";

import {
  assertNativeCoverageProof,
  validateBehaviorCoverage,
  behaviorCoverageReceiptSchema,
} from "@/lib/behavior-intelligence/coverage";
import { persistBehaviorCoverage } from "@/repositories/behavior-source.repository";
import { projectAgentTelemetry } from "@/domain/truth/agent-telemetry";

import { getAgentControlPlaneConfig } from "@/lib/agents/config";
import { calculateAgentStatus } from "@/lib/agents/status";
import { DetectionEvidenceBindingError, bindDetectionEvidenceV1Group } from "@/lib/detection-evidence-binding";
import { DetectionEvidenceContractError } from "@/lib/detection-evidence-v1";
import { getAgentControlPlaneRepository } from "@/repositories/agent-control-plane.repository.factory";
import { getInsiderRiskRepository } from "@/repositories/insider-risk.repository.factory";
import { agentEventSchema } from "@/schemas/agent-control-plane.schema";
import { AgentControlPlaneError } from "@/services/agent-control-plane/errors";
import { ingestTelemetryEvent, minimizeTelemetry } from "@/services/insider-risk/ingestion.service";
import type {
  AgentEventBatchInput,
  AgentEventBatchOutcome,
  AgentEventBatchResult,
  AgentIdentity,
  ManagedAgentRecord,
} from "@/types/agent-control-plane";
import type { NormalizedTelemetryEvent } from "@/types/insider-risk";
import { isWellFormedUnsupportedTelemetryEventSchemaVersion } from "@/types/telemetry-contract";

type ParsedBatchEvent = { index: number; event: NormalizedTelemetryEvent };

function rawEventIdentity(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const record = value as Record<string, unknown>;
  const eventId = typeof record.eventId === "string" && record.eventId.length <= 200 ? record.eventId : undefined;
  const transportSequence =
    Number.isInteger(record.transportSequence) && Number(record.transportSequence) >= 0
      ? Number(record.transportSequence)
      : undefined;
  return { eventId, transportSequence };
}

function rawScopeMatches(value: unknown, identity: AgentIdentity) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return true;
  const record = value as Record<string, unknown>;
  return (
    [
      ["tenantId", identity.tenantId],
      ["organizationId", identity.organizationId],
      ["environmentId", identity.environmentId],
      ["deviceId", identity.deviceId],
    ] as const
  ).every(([field, expected]) => record[field] === undefined || record[field] === expected);
}

function addOutcome(result: AgentEventBatchResult, outcome: AgentEventBatchOutcome) {
  result.outcomes.push(outcome);
  if (outcome.disposition === "accepted") result.accepted += 1;
  if (outcome.disposition === "duplicate") result.duplicates += 1;
  if (outcome.disposition === "retryable_failure") {
    result.rejected += 1;
    result.retryable += 1;
  }
  if (outcome.disposition === "permanent_rejection") result.rejected += 1;
}

function rejectEvent(
  result: AgentEventBatchResult,
  event: Pick<NormalizedTelemetryEvent, "eventId" | "transportSequence">,
  code: string,
  message: string,
  retryable = false,
) {
  addOutcome(result, {
    eventId: event.eventId,
    transportSequence: event.transportSequence,
    disposition: retryable ? "retryable_failure" : "permanent_rejection",
    code,
    message,
  });
  result.errors.push(
    retryable
      ? { eventId: event.eventId, code, message, disposition: "retry" }
      : { eventId: event.eventId, code, message, disposition: "quarantine" },
  );
}

function linkedEvidenceId(event: NormalizedTelemetryEvent) {
  const value = event.metadata.detectionEvidenceId;
  return typeof value === "string" ? value : undefined;
}

function updateLastEvent(
  event: NormalizedTelemetryEvent,
  current: { at?: string; userId?: string; userDisplayName?: string },
) {
  if (!current.at || event.occurredAt > current.at) current.at = event.occurredAt;
  if (event.eventType === "behavior_coverage_report") return;
  if (event.userId?.trim()) current.userId = event.userId.trim();
  const displayName =
    typeof event.metadata.userDisplayName === "string" ? event.metadata.userDisplayName.trim() : undefined;
  if (displayName) current.userDisplayName = displayName;
}

export async function ingestAgentEventBatch(
  identity: AgentIdentity,
  batch: AgentEventBatchInput,
): Promise<AgentEventBatchResult> {
  const config = getAgentControlPlaneConfig();
  if (batch.events.length > config.eventBatchMaximum) {
    throw new AgentControlPlaneError(
      "BATCH_LIMIT_EXCEEDED",
      `A maximum of ${config.eventBatchMaximum} events is allowed.`,
      413,
    );
  }

  const result: AgentEventBatchResult = {
    schemaVersion: "1.1",
    batchId: batch.batchId,
    accepted: 0,
    duplicates: 0,
    rejected: 0,
    retryable: 0,
    outcomes: [],
    errors: [],
    receivedAt: new Date().toISOString(),
  };
  const parsedEvents: ParsedBatchEvent[] = [];

  for (const [index, rawEvent] of batch.events.entries()) {
    const identityFields = rawEventIdentity(rawEvent);
    if (!rawScopeMatches(rawEvent, identity)) {
      const eventId = identityFields.eventId ?? `transport:${identityFields.transportSequence ?? index}`;
      rejectEvent(
        result,
        { eventId, transportSequence: identityFields.transportSequence },
        "EVENT_SCOPE_MISMATCH",
        "Event scope does not match the authenticated Agent identity.",
      );
      continue;
    }

    const parsed = agentEventSchema.safeParse(rawEvent);
    if (!parsed.success) {
      if (!identityFields.eventId && identityFields.transportSequence === undefined) {
        throw new AgentControlPlaneError(
          "VALIDATION_FAILED",
          "An invalid event could not be mapped safely to its durable queue identity.",
          422,
        );
      }
      const eventId = identityFields.eventId ?? `transport:${identityFields.transportSequence}`;
      const rawSchemaVersion =
        rawEvent && typeof rawEvent === "object" && !Array.isArray(rawEvent)
          ? (rawEvent as Record<string, unknown>).schemaVersion
          : undefined;
      if (isWellFormedUnsupportedTelemetryEventSchemaVersion(rawSchemaVersion)) {
        rejectEvent(
          result,
          { eventId, transportSequence: identityFields.transportSequence },
          "EVENT_SCHEMA_UNSUPPORTED",
          "Event schema is not supported by this control-plane version; retry after a compatibility update.",
          true,
        );
      } else {
        rejectEvent(
          result,
          { eventId, transportSequence: identityFields.transportSequence },
          "EVENT_CONTRACT_REJECTED",
          "Event failed the supported telemetry contract and requires local quarantine.",
        );
      }
      continue;
    }

    parsedEvents.push({
      index,
      event: minimizeTelemetry({
        ...parsed.data,
        tenantId: identity.tenantId,
        organizationId: identity.organizationId,
        environmentId: identity.environmentId,
        deviceId: identity.deviceId,
      }),
    });
  }

  const handled = new Set<number>();
  const lastEvent: { at?: string; userId?: string; userDisplayName?: string } = {};
  const insiderRisk = getInsiderRiskRepository();

  for (const evidenceEntry of parsedEvents.filter(({ event }) => event.eventType === "detection_evidence")) {
    if (handled.has(evidenceEntry.index)) continue;
    const evidence = evidenceEntry.event.detectionEvidence;
    const sourceEntry = evidence
      ? parsedEvents.find(({ event }) => event.eventId === evidence.sourceEventId)
      : undefined;
    const expectedAlertId = evidence ? `alert_evt_${evidence.contentSha256.slice(0, 32)}` : undefined;
    const alertEntry = parsedEvents.find(
      ({ event }) =>
        event.eventType === "alert_raised" &&
        (event.eventId === expectedAlertId || linkedEvidenceId(event) === evidence?.evidenceId),
    );

    if (!sourceEntry || !alertEntry || !evidence) {
      handled.add(evidenceEntry.index);
      rejectEvent(
        result,
        evidenceEntry.event,
        "DETECTION_EVIDENCE_GROUP_INCOMPLETE",
        "Detection evidence requires its exact source and alert records in the same batch.",
      );
      if (alertEntry) {
        handled.add(alertEntry.index);
        rejectEvent(
          result,
          alertEntry.event,
          "DETECTION_EVIDENCE_GROUP_INCOMPLETE",
          "Alert cannot be accepted without a complete verified detection evidence group.",
        );
      }
      continue;
    }

    try {
      const record = bindDetectionEvidenceV1Group({
        authenticatedScope: identity,
        sourceEvent: { ...sourceEntry.event, deviceId: identity.deviceId },
        evidenceEvent: { ...evidenceEntry.event, deviceId: identity.deviceId },
        alertEvent: { ...alertEntry.event, deviceId: identity.deviceId },
        ingestedAt: result.receivedAt,
      });
      const persisted = await insiderRisk.persistDetectionEvidenceGroup({
        record,
        sourceEvent: sourceEntry.event,
        evidenceEvent: evidenceEntry.event,
        alertEvent: alertEntry.event,
      });
      for (const entry of [sourceEntry, evidenceEntry, alertEntry]) {
        handled.add(entry.index);
        addOutcome(result, {
          eventId: entry.event.eventId,
          transportSequence: entry.event.transportSequence,
          disposition: persisted.status === "created" ? "accepted" : "duplicate",
        });
        updateLastEvent(entry.event, lastEvent);
      }
    } catch (error) {
      const permanent =
        error instanceof DetectionEvidenceContractError || error instanceof DetectionEvidenceBindingError;
      const entries = permanent ? [evidenceEntry, alertEntry] : [sourceEntry, evidenceEntry, alertEntry];
      for (const entry of entries) {
        handled.add(entry.index);
        rejectEvent(
          result,
          entry.event,
          permanent ? "DETECTION_EVIDENCE_REJECTED" : "DETECTION_EVIDENCE_PERSISTENCE_RETRYABLE",
          permanent
            ? "Detection evidence failed canonical integrity or transport binding verification."
            : "Detection evidence group persistence remains pending for retry.",
          !permanent,
        );
      }
    }
  }

  const coverageAgent = parsedEvents.some(({ event }) => event.eventType === "behavior_coverage_report")
    ? await getAgentControlPlaneRepository().getAgent(identity, identity.agentId)
    : null;
  for (const entry of parsedEvents) {
    if (handled.has(entry.index)) continue;
    const { event } = entry;
    if (event.eventType === "detection_evidence" || (event.eventType === "alert_raised" && linkedEvidenceId(event))) {
      handled.add(entry.index);
      rejectEvent(
        result,
        event,
        "DETECTION_EVIDENCE_GROUP_INCOMPLETE",
        "Detection evidence and linked alerts are accepted only as a complete verified atomic group.",
      );
      continue;
    }

    if (event.eventType === "behavior_coverage_report") {
      try {
        const receipt = behaviorCoverageReceiptSchema.parse(event.metadata.behaviorCoverage);
        validateBehaviorCoverage(receipt, coverageAgent?.os ?? "", result.receivedAt);
        assertNativeCoverageProof(receipt, event.metadata.nativeCoverageProof);
        if (
          event.userId !== receipt.localActor ||
          event.simulatedScenarioId ||
          !["provider_observed", "partial"].includes(event.truthState)
        )
          throw new Error("invalid source");
      } catch {
        rejectEvent(
          result,
          event,
          "BEHAVIOR_COVERAGE_INVALID",
          "Source coverage failed actor, platform, continuity or loss validation.",
        );
        continue;
      }
    }
    try {
      const { ingestedAt: _ingestedAt, ...candidate } = event;
      const ingested = await ingestTelemetryEvent(candidate, identity.agentId);
      if ("processingDeferred" in ingested && ingested.processingDeferred) {
        rejectEvent(
          result,
          event,
          "PROCESSING_ALREADY_ACTIVE",
          "Event processing is already active; retry delivery later.",
          true,
        );
        continue;
      }
      await persistBehaviorCoverage(ingested.event, coverageAgent?.os ?? "");
      handled.add(entry.index);
      addOutcome(result, {
        eventId: event.eventId,
        transportSequence: event.transportSequence,
        disposition: ingested.duplicate ? "duplicate" : "accepted",
      });
      updateLastEvent(event, lastEvent);
    } catch {
      handled.add(entry.index);
      rejectEvent(result, event, "PROCESSING_RETRYABLE", "Event processing remains pending for retry.", true);
    }
  }

  const agentRepository = getAgentControlPlaneRepository();
  const agent = await agentRepository.getAgent(identity, identity.agentId);
  if (agent && lastEvent.at) {
    const next: ManagedAgentRecord = {
      ...agent,
      lastEventAt: agent.lastEventAt && agent.lastEventAt > lastEvent.at ? agent.lastEventAt : lastEvent.at,
      owner: lastEvent.userDisplayName ?? lastEvent.userId ?? agent.owner,
      telemetryState: "streaming" as const,
      updatedAt: result.receivedAt,
    };
    const persistedEvent = await insiderRisk.getLatestDeviceTelemetryEvent(identity, identity.deviceId);
    next.telemetryState = projectAgentTelemetry(next, persistedEvent, new Date(), config.heartbeatOfflineSeconds);
    next.status = calculateAgentStatus(next);
    await agentRepository.updateAgent(next);
  }
  return result;
}
