import { createHash, timingSafeEqual } from "node:crypto";

import {
  DETECTION_EVIDENCE_V1_PRIVACY_BOUNDARY,
  DETECTION_EVIDENCE_V1_SCHEMA_VERSION,
  DetectionEvidenceContractError,
  compareDetectionAttackMapping,
  compareDetectionEntityId,
  compareDetectionEvidenceUtf8,
  compareDetectionRiskFactor,
  detectionEvidenceMissingReasonOrder,
  failDetectionEvidenceContract,
  parseDetectionEvidenceShape,
  parseDetectionEvidenceTimestamp,
} from "./detection-evidence-v1-contract.ts";
import type {
  DetectionEvidenceCompleteness,
  DetectionEvidenceV1,
  DetectionMissingEvidenceReason,
} from "@/types/detection-evidence";

export {
  DETECTION_EVIDENCE_V1_MAX_JSON_BYTES,
  DETECTION_EVIDENCE_V1_PRIVACY_BOUNDARY,
  DETECTION_EVIDENCE_V1_SCHEMA_VERSION,
  DetectionEvidenceContractError,
} from "./detection-evidence-v1-contract.ts";

class CanonicalWriter {
  private readonly chunks: Buffer[] = [];

  string(value: string) {
    const encoded = Buffer.from(value, "utf8");
    this.u64(encoded.length);
    this.chunks.push(encoded);
  }
  optionalString(value: string | undefined) {
    this.u8(value === undefined ? 0 : 1);
    if (value !== undefined) this.string(value);
  }
  optionalU64(value: number | undefined) {
    this.u8(value === undefined ? 0 : 1);
    if (value !== undefined) this.u64(value);
  }
  boolean(value: boolean) { this.u8(value ? 1 : 0); }
  u8(value: number) { this.chunks.push(Buffer.from([value])); }
  i16(value: number) { const bytes = Buffer.allocUnsafe(2); bytes.writeInt16BE(value); this.chunks.push(bytes); }
  u64(value: number) { const bytes = Buffer.allocUnsafe(8); bytes.writeBigUInt64BE(BigInt(value)); this.chunks.push(bytes); }
  timestamp(value: string, field: string) { this.string(parseDetectionEvidenceTimestamp(value, field)); }
  optionalTimestamp(value: string | undefined, field: string) {
    this.u8(value === undefined ? 0 : 1);
    if (value !== undefined) this.timestamp(value, field);
  }
  sortedStrings(values: readonly string[]) {
    const sorted = [...values].sort(compareDetectionEvidenceUtf8);
    this.u64(sorted.length);
    for (const value of sorted) this.string(value);
  }
  finish() { return Buffer.concat(this.chunks); }
}

function expectedCompleteness(evidence: DetectionEvidenceV1): {
  completeness: DetectionEvidenceCompleteness;
  reasons: DetectionMissingEvidenceReason[];
} {
  const reasons = new Set<DetectionMissingEvidenceReason>();
  if (evidence.truthState === "simulated") reasons.add("simulated_source");
  if (evidence.truthState === "delayed") reasons.add("source_truth_delayed");
  if (evidence.truthState === "partial") reasons.add("source_truth_partial");
  const provider = evidence.providerQuality;
  if (provider.providerId === "unresolved" || provider.coverageScope === "unresolved") reasons.add("provider_truth_unavailable");
  if (provider.collectionMode === "starting") reasons.add("provider_starting");
  if (provider.collectionMode === "unavailable") reasons.add("provider_unavailable");
  if (provider.providerState === "starting") reasons.add("provider_starting");
  if (provider.providerState === "degraded") reasons.add("provider_degraded");
  if (["error", "disabled", "not_supported"].includes(provider.providerState)) reasons.add("provider_unavailable");
  if (provider.coverage === "partial") reasons.add("coverage_partial");
  if (provider.coverage === "unknown") reasons.add("coverage_unknown");
  if (provider.coverage === "unavailable") reasons.add("coverage_unavailable");
  if (provider.lossCounter > 0) reasons.add("provider_loss_recorded");
  if (provider.restartCounter > 0) reasons.add("provider_restart_recorded");
  if (!provider.qualityObservedAt) reasons.add("quality_timestamp_unavailable");
  const ordered = [...reasons].sort((left, right) => detectionEvidenceMissingReasonOrder.indexOf(left) - detectionEvidenceMissingReasonOrder.indexOf(right));
  const providerLimited = provider.lossCounter > 0 || provider.restartCounter > 0
    || provider.providerState !== "active" || ["starting", "unavailable"].includes(provider.collectionMode)
    || provider.coverage === "unavailable";
  return {
    completeness: evidence.truthState === "simulated" ? "simulated" : providerLimited ? "provider_limited" : ordered.length ? "partial" : "complete",
    reasons: ordered,
  };
}

export function canonicalDetectionEvidenceV1Bytes(value: DetectionEvidenceV1) {
  const evidence = parseDetectionEvidenceShape(value);
  const writer = new CanonicalWriter();
  writer.string("insideer-eye:detection-evidence:v1");
  writer.string(evidence.evidenceId);
  writer.string(evidence.schemaVersion);
  writer.timestamp(evidence.createdAt, "createdAt");
  writer.string(evidence.sourceEventId);
  writer.optionalString(evidence.agentSessionId);
  writer.optionalU64(evidence.sourceSequenceNumber);
  writer.optionalString(evidence.causalityId);
  writer.string(evidence.ruleId);
  writer.string(evidence.ruleVersion);
  writer.string(evidence.ruleMode);
  writer.boolean(evidence.matched);
  writer.u8(evidence.riskScore);
  writer.string(evidence.riskLevel);
  writer.string(evidence.category);
  writer.string(evidence.action);
  writer.string(evidence.outcome);
  writer.string(evidence.kind);
  writer.string(evidence.dataset);
  const mappings = [...evidence.attackMappings].sort(compareDetectionAttackMapping);
  writer.u64(mappings.length);
  for (const mapping of mappings) {
    writer.string(mapping.techniqueId); writer.string(mapping.techniqueName); writer.string(mapping.tacticId);
    writer.string(mapping.tacticName); writer.u8(mapping.confidence); writer.string(mapping.evidenceBasis);
  }
  writer.sortedStrings(evidence.matchedFactors);
  const factors = [...evidence.riskFactors].sort(compareDetectionRiskFactor);
  writer.u64(factors.length);
  for (const factor of factors) {
    writer.string(factor.id); writer.string(factor.label); writer.i16(factor.delta); writer.string(factor.reason); writer.string(factor.evidence);
  }
  const entities = [...evidence.entityIds].sort(compareDetectionEntityId);
  writer.u64(entities.length);
  for (const entity of entities) { writer.string(entity.kind); writer.string(entity.id); }
  writer.string(evidence.truthState);
  writer.string(evidence.providerQuality.providerId);
  writer.string(evidence.providerQuality.providerState);
  writer.string(evidence.providerQuality.collectionMode);
  writer.string(evidence.providerQuality.coverage);
  writer.string(evidence.providerQuality.coverageScope);
  writer.u64(evidence.providerQuality.lossCounter);
  writer.u64(evidence.providerQuality.restartCounter);
  writer.optionalTimestamp(evidence.providerQuality.qualityObservedAt, "qualityObservedAt");
  writer.timestamp(evidence.observationTime, "observationTime");
  writer.string(evidence.completeness);
  const missing = [...evidence.missingEvidence].sort(
    (left, right) => detectionEvidenceMissingReasonOrder.indexOf(left) - detectionEvidenceMissingReasonOrder.indexOf(right),
  );
  writer.u64(missing.length);
  for (const reason of missing) writer.string(reason);
  writer.string(evidence.privacyBoundary);
  writer.sortedStrings(evidence.screenshotEvidenceIds);
  return writer.finish();
}

export function calculateDetectionEvidenceV1Sha256(value: DetectionEvidenceV1) {
  return createHash("sha256").update(canonicalDetectionEvidenceV1Bytes(value)).digest("hex");
}

export function calculateDetectionEvidenceV1Id(value: DetectionEvidenceV1) {
  const evidence = parseDetectionEvidenceShape(value);
  const writer = new CanonicalWriter();
  writer.string("insideer-eye:detection-evidence:identity:v1");
  writer.string(evidence.schemaVersion);
  writer.string(evidence.sourceEventId);
  writer.optionalString(evidence.agentSessionId);
  writer.optionalU64(evidence.sourceSequenceNumber);
  writer.optionalString(evidence.causalityId);
  writer.string(evidence.ruleId);
  writer.string(evidence.ruleVersion);
  return `det_ev_${createHash("sha256").update(writer.finish()).digest("hex").slice(0, 32)}`;
}

export function verifyDetectionEvidenceV1Hash(value: unknown): {
  state: "verified" | "mismatch" | "unsupported";
  computedSha256?: string;
  reason?: string;
} {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const version = (value as Record<string, unknown>).schemaVersion;
    if (typeof version === "string" && version.split(".")[0] !== "1") {
      return { state: "unsupported", reason: `Unsupported DetectionEvidence major version: ${version}.` };
    }
  }
  try {
    const evidence = parseDetectionEvidenceShape(value);
    if (evidence.schemaVersion !== DETECTION_EVIDENCE_V1_SCHEMA_VERSION) {
      return { state: "unsupported", reason: `Unsupported DetectionEvidence version: ${evidence.schemaVersion}.` };
    }
    const computedSha256 = calculateDetectionEvidenceV1Sha256(evidence);
    const claimed = Buffer.from(evidence.contentSha256, "hex");
    const computed = Buffer.from(computedSha256, "hex");
    return timingSafeEqual(claimed, computed)
      ? { state: "verified", computedSha256 }
      : { state: "mismatch", computedSha256, reason: "DetectionEvidenceV1 canonical SHA-256 mismatch." };
  } catch (error) {
    return { state: "mismatch", reason: error instanceof Error ? error.message : "Invalid DetectionEvidenceV1." };
  }
}

export function parseDetectionEvidenceV1(value: unknown): DetectionEvidenceV1 {
  const evidence = parseDetectionEvidenceShape(value);
  if (evidence.schemaVersion !== DETECTION_EVIDENCE_V1_SCHEMA_VERSION) failDetectionEvidenceContract("unsupported", `Unsupported DetectionEvidence version: ${evidence.schemaVersion}.`);
  if (!evidence.matched || evidence.ruleMode === "disabled") failDetectionEvidenceContract("malformed", "DetectionEvidenceV1 analytic result is not a matched enabled rule.");
  if (evidence.privacyBoundary !== DETECTION_EVIDENCE_V1_PRIVACY_BOUNDARY) failDetectionEvidenceContract("malformed", "DetectionEvidenceV1 privacy boundary does not match the Agent contract.");
  if (evidence.evidenceId !== calculateDetectionEvidenceV1Id(evidence)) failDetectionEvidenceContract("identity", "DetectionEvidenceV1 stable identity mismatch.");
  const expected = expectedCompleteness(evidence);
  if (evidence.completeness !== expected.completeness || evidence.missingEvidence.length !== expected.reasons.length
    || evidence.missingEvidence.some((reason, index) => reason !== expected.reasons[index])) {
    failDetectionEvidenceContract("completeness", "DetectionEvidenceV1 completeness does not match its frozen provider truth.");
  }
  const verification = verifyDetectionEvidenceV1Hash(evidence);
  if (verification.state !== "verified") failDetectionEvidenceContract(
    verification.state === "unsupported" ? "unsupported" : "hash_mismatch",
    verification.reason ?? "DetectionEvidenceV1 hash verification failed.",
  );
  return evidence;
}

export function validateDetectionEvidenceV1(value: unknown) {
  try {
    return { ok: true as const, evidence: parseDetectionEvidenceV1(value) };
  } catch (error) {
    return {
      ok: false as const,
      error: error instanceof DetectionEvidenceContractError
        ? error
        : new DetectionEvidenceContractError("malformed", "Invalid DetectionEvidenceV1."),
    };
  }
}
