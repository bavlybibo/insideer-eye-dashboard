import { parseDetectionEvidenceV1 } from "./detection-evidence-v1.ts";
import {
  compareDetectionEntityId,
  parseDetectionEvidenceTimestamp,
} from "./detection-evidence-v1-contract.ts";
import type {
  DetectionEntityIdV1,
  DetectionEvidenceRecord,
  DetectionEvidenceV1,
} from "@/types/detection-evidence";

export class DetectionEvidenceBindingError extends Error {
  readonly code: "scope_mismatch" | "source_mismatch" | "alert_mismatch" | "immutable_conflict";

  constructor(code: DetectionEvidenceBindingError["code"], message: string) {
    super(message);
    this.code = code;
    this.name = "DetectionEvidenceBindingError";
  }
}

export type DetectionEvidenceTransportScope = {
  tenantId: string;
  organizationId: string;
  environmentId: string;
  deviceId: string;
};

export type DetectionEvidenceTransportEvent = DetectionEvidenceTransportScope & {
  eventId: string;
  eventType: string;
  occurredAt: string;
  agentSessionId?: string;
  sourceSequenceNumber?: number;
  transportSequence?: number;
  truthState: string;
  normalized?: { category: string; action: string; outcome: string; kind: string; producer: string; dataset: string };
  entityIds?: { device?: string; user?: string; process?: string; parentProcess?: string; file?: string; destination?: string; removableDevice?: string };
  causality?: { id: string; parentEventId?: string };
  detectionEvidence?: DetectionEvidenceV1;
  metadata: Record<string, unknown>;
  ingestedAt?: string;
};

function sameScope(left: DetectionEvidenceTransportScope, right: DetectionEvidenceTransportScope) {
  return left.tenantId === right.tenantId && left.organizationId === right.organizationId
    && left.environmentId === right.environmentId && left.deviceId === right.deviceId;
}

function metadataString(event: DetectionEvidenceTransportEvent, key: string) {
  const value = event.metadata[key];
  return typeof value === "string" ? value : undefined;
}

function sameInstant(left: string, right: string) {
  return parseDetectionEvidenceTimestamp(left, "timestamp") === parseDetectionEvidenceTimestamp(right, "timestamp");
}

function sourceEntityIds(event: DetectionEvidenceTransportEvent) {
  const values: DetectionEntityIdV1[] = [];
  for (const [kind, id] of [
    ["device", event.entityIds?.device], ["user", event.entityIds?.user],
    ["process", event.entityIds?.process], ["parent_process", event.entityIds?.parentProcess],
    ["file", event.entityIds?.file], ["destination", event.entityIds?.destination],
    ["removable_device", event.entityIds?.removableDevice],
  ] as const) if (id) values.push({ kind, id });
  return values.sort(compareDetectionEntityId);
}

function sameEntityIds(left: readonly DetectionEntityIdV1[], right: readonly DetectionEntityIdV1[]) {
  const a = [...left].sort(compareDetectionEntityId);
  const b = [...right].sort(compareDetectionEntityId);
  return a.length === b.length && a.every((value, index) => compareDetectionEntityId(value, b[index]!) === 0);
}

export function bindDetectionEvidenceV1Group(input: {
  authenticatedScope: DetectionEvidenceTransportScope;
  sourceEvent: DetectionEvidenceTransportEvent;
  evidenceEvent: DetectionEvidenceTransportEvent;
  alertEvent: DetectionEvidenceTransportEvent;
  ingestedAt?: string;
}): DetectionEvidenceRecord {
  const { authenticatedScope, sourceEvent, evidenceEvent, alertEvent } = input;
  for (const event of [sourceEvent, evidenceEvent, alertEvent]) {
    if (!sameScope(event, authenticatedScope)) throw new DetectionEvidenceBindingError("scope_mismatch", "Detection evidence transport scope does not match the authenticated Agent.");
  }
  if (evidenceEvent.eventType !== "detection_evidence" || !evidenceEvent.detectionEvidence) {
    throw new DetectionEvidenceBindingError("source_mismatch", "The evidence member is not a dedicated detection_evidence event.");
  }
  const evidence = parseDetectionEvidenceV1(evidenceEvent.detectionEvidence);
  const identity = evidence.contentSha256.slice(0, 32);
  if (evidenceEvent.eventId !== `evidence_evt_${identity}` || alertEvent.eventId !== `alert_evt_${identity}`) {
    throw new DetectionEvidenceBindingError("alert_mismatch", "Detection evidence transport event identities are not stable for the canonical hash.");
  }
  if (evidence.sourceEventId !== sourceEvent.eventId || evidenceEvent.causality?.parentEventId !== sourceEvent.eventId
    || alertEvent.causality?.parentEventId !== sourceEvent.eventId) {
    throw new DetectionEvidenceBindingError("source_mismatch", "Detection evidence or alert does not bind to the submitted source event.");
  }
  if (evidence.agentSessionId !== sourceEvent.agentSessionId || evidence.sourceSequenceNumber !== sourceEvent.sourceSequenceNumber
    || evidence.causalityId !== (sourceEvent.causality?.id || undefined)) {
    throw new DetectionEvidenceBindingError("source_mismatch", "Detection evidence session, sequence, or causality does not match its source event.");
  }
  if (!sourceEvent.normalized || evidence.category !== sourceEvent.normalized.category || evidence.action !== sourceEvent.normalized.action
    || evidence.outcome !== sourceEvent.normalized.outcome || evidence.kind !== sourceEvent.normalized.kind
    || evidence.dataset !== sourceEvent.normalized.dataset || evidence.truthState !== sourceEvent.truthState
    || !sameInstant(evidence.observationTime, sourceEvent.occurredAt) || !sameEntityIds(evidence.entityIds, sourceEntityIds(sourceEvent))) {
    throw new DetectionEvidenceBindingError("source_mismatch", "DetectionEvidenceV1 analytic facts do not match the bound source event.");
  }
  if (evidenceEvent.agentSessionId !== sourceEvent.agentSessionId || evidenceEvent.sourceSequenceNumber !== sourceEvent.sourceSequenceNumber
    || evidenceEvent.truthState !== evidence.truthState || !sameInstant(evidenceEvent.occurredAt, evidence.createdAt)
    || evidenceEvent.normalized?.category !== "detection" || evidenceEvent.normalized.action !== "evidence"
    || evidenceEvent.normalized.outcome !== "success" || evidenceEvent.normalized.kind !== "finding"
    || evidenceEvent.normalized.dataset !== "endpoint.detection_evidence" || Object.keys(evidenceEvent.metadata).length !== 0) {
    throw new DetectionEvidenceBindingError("source_mismatch", "The dedicated evidence event does not match the Agent M3 transport contract.");
  }
  if (alertEvent.eventType !== "alert_raised"
    || metadataString(alertEvent, "detectionEvidenceId") !== evidence.evidenceId
    || metadataString(alertEvent, "detectionEvidenceContentSha256") !== evidence.contentSha256
    || metadataString(alertEvent, "detectionEvidenceCompleteness") !== evidence.completeness
    || metadataString(alertEvent, "ruleId") !== evidence.ruleId
    || metadataString(alertEvent, "ruleVersion") !== evidence.ruleVersion
    || alertEvent.truthState !== evidence.truthState) {
    throw new DetectionEvidenceBindingError("alert_mismatch", "The alert does not bind to the exact evidence identity, hash, completeness, rule, and source truth.");
  }
  const sourceTransport = sourceEvent.transportSequence;
  const evidenceTransport = evidenceEvent.transportSequence;
  const alertTransport = alertEvent.transportSequence;
  if (sourceTransport !== undefined || evidenceTransport !== undefined || alertTransport !== undefined) {
    if (sourceTransport === undefined || evidenceTransport !== sourceTransport + 1 || alertTransport !== sourceTransport + 2) {
      throw new DetectionEvidenceBindingError("source_mismatch", "Detection batch transport members are not contiguous source/evidence/alert records.");
    }
  }
  return {
    ...evidence,
    tenantId: authenticatedScope.tenantId,
    organizationId: authenticatedScope.organizationId,
    environmentId: authenticatedScope.environmentId,
    evidenceEventId: evidenceEvent.eventId,
    alertEventId: alertEvent.eventId,
    integrityState: "verified",
    ingestedAt: input.ingestedAt ?? new Date().toISOString(),
  };
}

export function detectionEvidencePersistenceDecision(
  existing: DetectionEvidenceRecord | null,
  candidate: DetectionEvidenceRecord,
): "insert" | "duplicate" {
  if (!existing) return "insert";
  if (existing.tenantId !== candidate.tenantId || existing.organizationId !== candidate.organizationId
    || existing.environmentId !== candidate.environmentId || existing.evidenceId !== candidate.evidenceId) {
    throw new DetectionEvidenceBindingError("scope_mismatch", "Existing evidence is outside the candidate scope.");
  }
  if (existing.contentSha256 !== candidate.contentSha256 || existing.sourceEventId !== candidate.sourceEventId
    || existing.evidenceEventId !== candidate.evidenceEventId || existing.alertEventId !== candidate.alertEventId) {
    throw new DetectionEvidenceBindingError("immutable_conflict", "DetectionEvidenceV1 identity already exists with different immutable content or binding.");
  }
  return "duplicate";
}
