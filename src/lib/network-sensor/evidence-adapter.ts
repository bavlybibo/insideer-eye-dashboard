import { calculateDetectionEvidenceV1Id, calculateDetectionEvidenceV1Sha256, DETECTION_EVIDENCE_V1_PRIVACY_BOUNDARY, parseDetectionEvidenceV1 } from "@/lib/detection-evidence-v1";
import { detectionEvidenceMissingReasonOrder } from "@/lib/detection-evidence-v1-contract";
import { networkFailure } from "@/lib/network-sensor/errors";
import { networkIdentityHash } from "@/lib/network-sensor/identity";
import type { DetectionEvidenceV1, DetectionMissingEvidenceReason } from "@/types/detection-evidence";
import type { NetworkIdentity, NetworkRecord } from "@/types/network-sensor";

type Detection = Extract<NetworkRecord, { recordType: "detection" }>;
export const networkEvidenceFieldClassification = {
  schemaVersion: "DERIVED", evidenceId: "DERIVED", createdAt: "EXACT_SOURCE", contentSha256: "DERIVED", sourceEventId: "DERIVED",
  agentSessionId: "NOT_APPLICABLE", sourceSequenceNumber: "UNAVAILABLE", causalityId: "NOT_APPLICABLE",
  ruleId: "EXACT_SOURCE", ruleVersion: "EXACT_SOURCE", ruleMode: "DERIVED", matched: "DERIVED", riskScore: "EXACT_SOURCE",
  riskLevel: "DERIVED", category: "DERIVED", action: "DERIVED", outcome: "DERIVED", kind: "DERIVED", dataset: "DERIVED",
  attackMappings: "DERIVED", matchedFactors: "EXACT_SOURCE", riskFactors: "NOT_APPLICABLE", entityIds: "UNAVAILABLE",
  truthState: "EXACT_SOURCE", providerQuality: "DERIVED", observationTime: "EXACT_SOURCE", completeness: "DERIVED",
  missingEvidence: "DERIVED", privacyBoundary: "DERIVED", screenshotEvidenceIds: "PROHIBITED",
} as const;

function quality(source: Detection): DetectionEvidenceV1["providerQuality"] {
  const value = source.quality;
  if (["replay", "simulated"].includes(value.collectionMode) && source.truthState !== "simulated") networkFailure("PERMANENT_REJECTION", 422, "Replay/simulation cannot become observed evidence.");
  if (value.collectionMode === "flow_export") networkFailure("PERMANENT_REJECTION", 422, "IPFIX/flow-export evidence is outside N1.");
  return {
    providerId: value.providerId,
    providerState: value.providerState === "offline" ? "degraded" : value.providerState,
    collectionMode: value.collectionMode === "replay" ? "simulated" : value.collectionMode,
    coverage: value.coverage, coverageScope: value.coverageScope,
    lossCounter: value.lossCounter, restartCounter: value.restartCounter, qualityObservedAt: value.observedAt,
  };
}

function completeness(source: Detection, provider: DetectionEvidenceV1["providerQuality"]) {
  const reasons = new Set<DetectionMissingEvidenceReason>();
  if (source.truthState === "simulated") reasons.add("simulated_source");
  if (source.truthState === "partial") reasons.add("source_truth_partial");
  if (source.truthState === "delayed") reasons.add("source_truth_delayed");
  if (provider.providerId === "unresolved" || provider.coverageScope === "unresolved") reasons.add("provider_truth_unavailable");
  if (provider.providerState === "starting") reasons.add("provider_starting");
  if (provider.providerState === "degraded") reasons.add("provider_degraded");
  if (["error", "disabled", "not_supported"].includes(provider.providerState) || provider.collectionMode === "unavailable") reasons.add("provider_unavailable");
  if (provider.coverage === "partial") reasons.add("coverage_partial");
  if (provider.coverage === "unknown") reasons.add("coverage_unknown");
  if (provider.coverage === "unavailable") reasons.add("coverage_unavailable");
  if (provider.lossCounter > 0) reasons.add("provider_loss_recorded");
  if (provider.restartCounter > 0) reasons.add("provider_restart_recorded");
  if (!provider.qualityObservedAt) reasons.add("quality_timestamp_unavailable");
  const limited = provider.providerState !== "active" || provider.collectionMode === "unavailable" || provider.coverage === "unavailable" || provider.lossCounter > 0 || provider.restartCounter > 0;
  const result = source.truthState === "simulated" ? "simulated" : limited ? "provider_limited" : reasons.size ? "partial" : "complete";
  const rank = { complete: 0, partial: 1, provider_limited: 2, simulated: 3 };
  if ((source.missingEvidence.length > 0 && result === "complete") || rank[result] < rank[source.completeness]) {
    networkFailure("PERMANENT_REJECTION", 422, "Source limitations cannot be represented without strengthening V1 truth.");
  }
  return { completeness: result, missingEvidence: detectionEvidenceMissingReasonOrder.filter((reason) => reasons.has(reason)) } as const;
}

export function adaptNetworkDetection(identity: NetworkIdentity, source: Detection, binding: {
  evaluatedAt: string;
  immutableSourceSha256: string;
  originalObservationIds: readonly string[];
}) {
  if (!Number.isFinite(Date.parse(binding.evaluatedAt)) || !/^[a-f0-9]{64}$/.test(binding.immutableSourceSha256)) networkFailure("PERMANENT_REJECTION", 422, "Immutable evaluation binding is required.");
  if (source.matchedFacts.length > 32 || new Set(source.matchedFacts).size !== source.matchedFacts.length || source.matchedFacts.some((fact) => Buffer.byteLength(fact, "utf8") > 512)) networkFailure("PERMANENT_REJECTION", 422, "Matched factors exceed V1 bounds.");
  if (source.evidenceIds.length === 0 || new Set(source.evidenceIds).size !== source.evidenceIds.length || source.evidenceIds.some((id) => !binding.originalObservationIds.includes(id))) networkFailure("PERMANENT_REJECTION", 422, "Original scoped observations are required.");
  const provider = quality(source);
  const truth = completeness(source, provider);
  const eventId = `network_detection_evt_${networkIdentityHash([identity.tenantId, identity.organizationId, identity.environmentId, identity.sensorId, source.detectionId, binding.immutableSourceSha256]).slice(0, 32)}`;
  // Explicit output construction: no endpoint binder, object spread, cast,
  // invented entity, screenshot, attack tactic or command authority.
  const evidence: DetectionEvidenceV1 = {
    schemaVersion: "1.0", evidenceId: "det_ev_pending", createdAt: binding.evaluatedAt, contentSha256: "0".repeat(64),
    sourceEventId: eventId, ruleId: source.ruleId, ruleVersion: source.ruleVersion, ruleMode: "audit", matched: true,
    riskScore: source.score, riskLevel: source.score < 20 ? "normal" : source.score < 40 ? "guarded" : source.score < 60 ? "elevated" : source.score < 80 ? "high" : "critical",
    category: "network", action: "detect", outcome: "success", kind: "finding", dataset: "network.detection",
    attackMappings: [], matchedFactors: source.matchedFacts.slice(), riskFactors: [], entityIds: [],
    truthState: source.truthState, providerQuality: provider, observationTime: source.observedAt,
    completeness: truth.completeness, missingEvidence: truth.missingEvidence,
    privacyBoundary: DETECTION_EVIDENCE_V1_PRIVACY_BOUNDARY, screenshotEvidenceIds: [],
  };
  evidence.evidenceId = calculateDetectionEvidenceV1Id(evidence);
  evidence.contentSha256 = calculateDetectionEvidenceV1Sha256(evidence);
  return { evidence: parseDetectionEvidenceV1(evidence), originalNetworkReasons: source.missingEvidence.slice(),
    originalObservationIds: source.evidenceIds.slice(), sourceClass: "NETWORK_SENSOR" as const, alertPromotion: "DISABLED" as const };
}
