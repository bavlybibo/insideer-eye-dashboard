import { createHash } from "node:crypto";

import { getInsiderRiskRepository } from "@/repositories/insider-risk.repository.factory";
import { ensureIncidentCaseForIncident } from "@/services/soc/incident-case.service";
import type {
  EvidenceRecord,
  ExplainableRiskAssessment,
  InsiderIncident,
  NormalizedTelemetryEvent,
  RuleMatch,
} from "@/types/insider-risk";

function stableId(prefix: string, ...parts: string[]) {
  return `${prefix}_${createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 22)}`;
}

function integrityHash(event: NormalizedTelemetryEvent) {
  return createHash("sha256").update(JSON.stringify(event)).digest("hex");
}

function severityForScore(score: number): InsiderIncident["severity"] {
  if (score >= 75) return "critical";
  if (score >= 50) return "high";
  if (score >= 25) return "medium";
  return "low";
}

function categoryForEvent(event: NormalizedTelemetryEvent): InsiderIncident["category"] {
  if (["file_copied", "file_uploaded", "bulk_directory_copy"].includes(event.eventType)) {
    return "data_protection";
  }
  if (
    event.eventType === "agent_tampering" ||
    event.eventType === "alert_raised" ||
    event.eventType.startsWith("process_")
  ) {
    return "endpoint";
  }
  if (event.eventType.includes("login") || event.eventType === "privileged_access") {
    return "identity";
  }
  return "policy";
}

function incidentTitle(event: NormalizedTelemetryEvent, matches: RuleMatch[]) {
  const agentTitle = typeof event.metadata.alertTitle === "string" ? event.metadata.alertTitle : undefined;
  if (agentTitle) return agentTitle;
  const primary = matches[0]?.title;
  if (primary) return primary;
  return `Elevated ${event.eventType.replaceAll("_", " ")} requires review`;
}

export async function createIncidentFromEvent(
  event: NormalizedTelemetryEvent,
  matches: RuleMatch[],
  risk: ExplainableRiskAssessment,
) {
  if (!matches.length) return null;

  const repository = getInsiderRiskRepository();
  const incidentId = stableId("inc", event.tenantId, event.environmentId, event.correlationId);
  const existing = await repository.getIncident(event, incidentId);

  const evidenceId = stableId("evd", event.tenantId, event.eventId, incidentId);
  const evidence: EvidenceRecord = {
    ...event,
    id: evidenceId,
    incidentId,
    eventId: event.eventId,
    type: "telemetry_event",
    title: `${event.eventType.replaceAll("_", " ")} observed`,
    summary: matches[0]?.explanation ?? "A normalized telemetry event was retained as evidence for analyst review.",
    source: event.source,
    observedAt: event.occurredAt,
    collectedAt: event.ingestedAt,
    integrityHash: integrityHash(event),
    confidence: event.confidence,
    privacyClassification: event.privacyClassification,
    truthState: event.truthState,
  };

  const now = new Date().toISOString();
  const incident: InsiderIncident = {
    ...event,
    id: incidentId,
    title: incidentTitle(event, matches),
    summary:
      typeof event.metadata.alertSummary === "string"
        ? event.metadata.alertSummary
        : `${matches.length} deterministic rule match${matches.length === 1 ? "" : "es"} raised an explainable risk score of ${risk.score}. Human review is required.`,
    status: "new",
    severity: severityForScore(risk.score),
    category: categoryForEvent(event),
    createdAt: now,
    updatedAt: now,
    relatedUserId: event.userId,
    relatedDeviceId: event.deviceId,
    detectionIds: matches.map((match) => match.id),
    eventIds: [event.eventId],
    evidenceIds: [evidenceId],
    riskAssessmentId: risk.id,
    evidenceCompleteness: risk.dataCompleteness,
    source: "privacy-first-insider-risk-engine",
    truthState: event.truthState,
    assignedTeam: "security_operations",
    nextAction: "Assign an owner and review the linked provider evidence.",
    verificationState: "pending",
    operationalContext: {
      behaviorTruthClass: event.behavior?.truthClass,
      processEntityId: event.process?.entityId ?? event.entityIds?.process,
      parentProcessEntityId: event.process?.parentEntityId ?? event.entityIds?.parentProcess,
      fileIdentityHash: event.behavior?.fileIdentity?.nativeFileIdHash ?? event.file?.sha256 ?? event.entityIds?.file,
      usbDeviceHash: event.usb?.deviceIdHash ?? event.entityIds?.removableDevice,
      networkIndicator: event.destination?.domain ?? event.destination?.ip,
      correlationReasons: event.behavior?.correlation?.reasons ?? [],
      sourceEvidenceIds: [event.eventId, ...(event.behavior?.correlation?.sourceEvidenceIds ?? [])],
    },
    version: 1,
  };

  const persistedIncident = existing ?? incident;
  if (!existing) await repository.createIncident(incident);
  // These writes are intentionally idempotent. A retry after a partial failure must repair
  // missing evidence/case state even when the incident row already exists.
  await repository.createEvidence(evidence);
  await ensureIncidentCaseForIncident(persistedIncident);
  return persistedIncident;
}
