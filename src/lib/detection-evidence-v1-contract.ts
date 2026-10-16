import type {
  DetectionAttackMappingV1,
  DetectionEntityIdV1,
  DetectionEvidenceV1,
  DetectionRiskFactorV1,
} from "@/types/detection-evidence";

export const DETECTION_EVIDENCE_V1_SCHEMA_VERSION = "1.0";
export const DETECTION_EVIDENCE_V1_PRIVACY_BOUNDARY = "Typed analytic facts only; no raw command lines, file contents, clipboard contents, typed text, window or document titles, message bodies, URL paths or query strings, packet payloads, arbitrary metadata, secrets, tokens, or credentials.";
export const DETECTION_EVIDENCE_V1_MAX_JSON_BYTES = 64 * 1024;

const MAX_STRING_BYTES = 512;
const MAXIMUMS = {
  attackMappings: 16, matchedFactors: 32, riskFactors: 32, entityIds: 16,
  missingEvidence: 16, screenshotEvidenceIds: 16,
} as const;

export const detectionEntityKindOrder = ["device", "user", "process", "parent_process", "file", "destination", "removable_device"] as const;
const RULE_MODES = ["disabled", "audit", "warn", "block"] as const;
const RISK_LEVELS = ["normal", "guarded", "elevated", "high", "critical"] as const;
const EVENT_KINDS = ["event", "state", "finding", "control"] as const;
const TRUTH_STATES = ["provider_observed", "simulated", "delayed", "partial"] as const;
const PROVIDER_STATES = ["starting", "active", "degraded", "error", "disabled", "not_supported"] as const;
const COLLECTION_MODES = ["starting", "native_event", "native_wake_reconciled", "reconciliation", "filesystem_notify", "session_bridge", "polling_metadata", "internal_runtime", "composite", "simulated", "unavailable"] as const;
const COVERAGE_STATES = ["full", "partial", "unavailable", "unknown"] as const;
const COMPLETENESS_STATES = ["complete", "partial", "provider_limited", "simulated"] as const;
export const detectionEvidenceMissingReasonOrder = [
  "source_truth_delayed", "source_truth_partial", "simulated_source", "provider_truth_unavailable",
  "provider_starting", "provider_degraded", "provider_unavailable", "coverage_partial",
  "coverage_unknown", "coverage_unavailable", "provider_loss_recorded", "provider_restart_recorded",
  "quality_timestamp_unavailable",
] as const;

const TOP_LEVEL_REQUIRED = [
  "evidenceId", "schemaVersion", "createdAt", "contentSha256", "sourceEventId",
  "ruleId", "ruleVersion", "ruleMode", "matched", "riskScore", "riskLevel",
  "category", "action", "outcome", "kind", "dataset", "attackMappings",
  "matchedFactors", "riskFactors", "entityIds", "truthState", "providerQuality",
  "observationTime", "completeness", "missingEvidence", "privacyBoundary", "screenshotEvidenceIds",
] as const;
const TOP_LEVEL_OPTIONAL = ["agentSessionId", "sourceSequenceNumber", "causalityId"] as const;

export class DetectionEvidenceContractError extends Error {
  readonly code: "malformed" | "unsupported" | "bounds" | "identity" | "completeness" | "hash_mismatch";

  constructor(code: DetectionEvidenceContractError["code"], message: string) {
    super(message);
    this.code = code;
    this.name = "DetectionEvidenceContractError";
  }
}

export function failDetectionEvidenceContract(code: DetectionEvidenceContractError["code"], message: string): never {
  throw new DetectionEvidenceContractError(code, message);
}

function record(value: unknown, field: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) failDetectionEvidenceContract("malformed", `${field} must be an object.`);
  return value as Record<string, unknown>;
}

function exactKeys(value: Record<string, unknown>, required: readonly string[], optional: readonly string[], field: string) {
  const allowed = new Set([...required, ...optional]);
  for (const key of Object.keys(value)) if (!allowed.has(key)) failDetectionEvidenceContract("malformed", `${field}.${key} is not part of DetectionEvidenceV1.`);
  for (const key of required) if (!(key in value)) failDetectionEvidenceContract("malformed", `${field}.${key} is required.`);
}

function boundedString(value: unknown, field: string) {
  if (typeof value !== "string" || value.length === 0 || Buffer.byteLength(value, "utf8") > MAX_STRING_BYTES) {
    failDetectionEvidenceContract("bounds", `${field} must contain 1-${MAX_STRING_BYTES} UTF-8 bytes.`);
  }
  return value;
}

function enumValue<const T extends readonly string[]>(value: unknown, values: T, field: string): T[number] {
  if (typeof value !== "string" || !values.includes(value as T[number])) failDetectionEvidenceContract("malformed", `${field} has an unsupported value.`);
  return value as T[number];
}

function integer(value: unknown, minimum: number, maximum: number, field: string) {
  if (!Number.isSafeInteger(value) || Number(value) < minimum || Number(value) > maximum) failDetectionEvidenceContract("bounds", `${field} is outside its integer bounds.`);
  return Number(value);
}

function array(value: unknown, maximum: number, field: string) {
  if (!Array.isArray(value) || value.length > maximum) failDetectionEvidenceContract("bounds", `${field} exceeds its collection bound.`);
  return value;
}

export function compareDetectionEvidenceUtf8(left: string, right: string) {
  return Buffer.compare(Buffer.from(left, "utf8"), Buffer.from(right, "utf8"));
}

function compareTuple(left: readonly (string | number)[], right: readonly (string | number)[]) {
  for (let index = 0; index < left.length; index += 1) {
    const a = left[index]!;
    const b = right[index]!;
    const compared = typeof a === "number" && typeof b === "number" ? a - b : compareDetectionEvidenceUtf8(String(a), String(b));
    if (compared !== 0) return compared;
  }
  return 0;
}

function assertNoDuplicates<T>(values: readonly T[], compare: (left: T, right: T) => number, field: string) {
  const sorted = [...values].sort(compare);
  for (let index = 1; index < sorted.length; index += 1) {
    if (compare(sorted[index - 1]!, sorted[index]!) === 0) failDetectionEvidenceContract("malformed", `${field} contains a duplicate value.`);
  }
}

export function parseDetectionEvidenceTimestamp(value: unknown, field: string) {
  const text = boundedString(value, field);
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(Z|[+-]\d{2}:\d{2})$/.exec(text);
  if (!match) failDetectionEvidenceContract("malformed", `${field} must be RFC3339 with no more than nanosecond precision.`);
  const [, year, month, day, hour, minute, second, fraction = "", zone] = match;
  const base = Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second));
  if (!Number.isFinite(base)) failDetectionEvidenceContract("malformed", `${field} is not a valid timestamp.`);
  const offset = zone === "Z" ? 0 : (zone.startsWith("+") ? 1 : -1) * (Number(zone.slice(1, 3)) * 60 + Number(zone.slice(4, 6)));
  const instant = new Date(base - offset * 60_000);
  const expected = new Date(base);
  if (expected.getUTCFullYear() !== Number(year) || expected.getUTCMonth() !== Number(month) - 1 || expected.getUTCDate() !== Number(day)
    || expected.getUTCHours() !== Number(hour) || expected.getUTCMinutes() !== Number(minute) || expected.getUTCSeconds() !== Number(second)) {
    failDetectionEvidenceContract("malformed", `${field} is not a valid calendar timestamp.`);
  }
  return `${instant.toISOString().slice(0, 19)}.${fraction.padEnd(9, "0")}Z`;
}

function parseAttackMappings(value: unknown) {
  const parsed = array(value, MAXIMUMS.attackMappings, "attackMappings").map((item, index) => {
    const entry = record(item, `attackMappings[${index}]`);
    exactKeys(entry, ["techniqueId", "techniqueName", "tacticId", "tacticName", "confidence", "evidenceBasis"], [], `attackMappings[${index}]`);
    return {
      techniqueId: boundedString(entry.techniqueId, "techniqueId"), techniqueName: boundedString(entry.techniqueName, "techniqueName"),
      tacticId: boundedString(entry.tacticId, "tacticId"), tacticName: boundedString(entry.tacticName, "tacticName"),
      confidence: integer(entry.confidence, 0, 100, "attackMappings.confidence"),
      evidenceBasis: boundedString(entry.evidenceBasis, "evidenceBasis"),
    } satisfies DetectionAttackMappingV1;
  });
  assertNoDuplicates(parsed, compareDetectionAttackMapping, "attackMappings");
  return parsed;
}

export function compareDetectionAttackMapping(left: DetectionAttackMappingV1, right: DetectionAttackMappingV1) {
  return compareTuple(
    [left.techniqueId, left.techniqueName, left.tacticId, left.tacticName, left.confidence, left.evidenceBasis],
    [right.techniqueId, right.techniqueName, right.tacticId, right.tacticName, right.confidence, right.evidenceBasis],
  );
}

function parseRiskFactors(value: unknown) {
  const parsed = array(value, MAXIMUMS.riskFactors, "riskFactors").map((item, index) => {
    const entry = record(item, `riskFactors[${index}]`);
    exactKeys(entry, ["id", "label", "delta", "reason", "evidence"], [], `riskFactors[${index}]`);
    return {
      id: boundedString(entry.id, "riskFactors.id"), label: boundedString(entry.label, "riskFactors.label"),
      delta: integer(entry.delta, -32768, 32767, "riskFactors.delta"),
      reason: boundedString(entry.reason, "riskFactors.reason"), evidence: boundedString(entry.evidence, "riskFactors.evidence"),
    } satisfies DetectionRiskFactorV1;
  });
  assertNoDuplicates(parsed, compareDetectionRiskFactor, "riskFactors");
  return parsed;
}

export function compareDetectionRiskFactor(left: DetectionRiskFactorV1, right: DetectionRiskFactorV1) {
  return compareTuple([left.id, left.label, left.delta, left.reason, left.evidence], [right.id, right.label, right.delta, right.reason, right.evidence]);
}

function parseEntityIds(value: unknown) {
  const parsed = array(value, MAXIMUMS.entityIds, "entityIds").map((item, index) => {
    const entry = record(item, `entityIds[${index}]`);
    exactKeys(entry, ["kind", "id"], [], `entityIds[${index}]`);
    return { kind: enumValue(entry.kind, detectionEntityKindOrder, "entityIds.kind"), id: boundedString(entry.id, "entityIds.id") } satisfies DetectionEntityIdV1;
  });
  assertNoDuplicates(parsed, compareDetectionEntityId, "entityIds");
  return parsed;
}

export function compareDetectionEntityId(left: DetectionEntityIdV1, right: DetectionEntityIdV1) {
  return detectionEntityKindOrder.indexOf(left.kind) - detectionEntityKindOrder.indexOf(right.kind)
    || compareDetectionEvidenceUtf8(left.id, right.id);
}

function parseStringSet(value: unknown, maximum: number, field: string) {
  const parsed = array(value, maximum, field).map((item) => boundedString(item, field));
  assertNoDuplicates(parsed, compareDetectionEvidenceUtf8, field);
  return parsed;
}

export function parseDetectionEvidenceShape(value: unknown): DetectionEvidenceV1 {
  if (Buffer.byteLength(JSON.stringify(value), "utf8") > DETECTION_EVIDENCE_V1_MAX_JSON_BYTES) failDetectionEvidenceContract("bounds", "DetectionEvidenceV1 exceeds 64 KiB.");
  const input = record(value, "evidence");
  exactKeys(input, TOP_LEVEL_REQUIRED, TOP_LEVEL_OPTIONAL, "evidence");
  const provider = record(input.providerQuality, "providerQuality");
  exactKeys(provider, ["providerId", "providerState", "collectionMode", "coverage", "coverageScope", "lossCounter", "restartCounter"], ["qualityObservedAt"], "providerQuality");
  const missingEvidence = array(input.missingEvidence, MAXIMUMS.missingEvidence, "missingEvidence")
    .map((item) => enumValue(item, detectionEvidenceMissingReasonOrder, "missingEvidence"));
  assertNoDuplicates(missingEvidence, (left, right) => detectionEvidenceMissingReasonOrder.indexOf(left) - detectionEvidenceMissingReasonOrder.indexOf(right), "missingEvidence");
  if (typeof input.matched !== "boolean") failDetectionEvidenceContract("malformed", "matched must be boolean.");
  const contentSha256 = boundedString(input.contentSha256, "contentSha256");
  if (!/^[0-9a-f]{64}$/.test(contentSha256)) failDetectionEvidenceContract("malformed", "contentSha256 must be lowercase SHA-256 hex.");
  return {
    evidenceId: boundedString(input.evidenceId, "evidenceId"), schemaVersion: boundedString(input.schemaVersion, "schemaVersion") as "1.0",
    createdAt: boundedString(input.createdAt, "createdAt"), contentSha256, sourceEventId: boundedString(input.sourceEventId, "sourceEventId"),
    ...(input.agentSessionId === undefined ? {} : { agentSessionId: boundedString(input.agentSessionId, "agentSessionId") }),
    ...(input.sourceSequenceNumber === undefined ? {} : { sourceSequenceNumber: integer(input.sourceSequenceNumber, 0, Number.MAX_SAFE_INTEGER, "sourceSequenceNumber") }),
    ...(input.causalityId === undefined ? {} : { causalityId: boundedString(input.causalityId, "causalityId") }),
    ruleId: boundedString(input.ruleId, "ruleId"), ruleVersion: boundedString(input.ruleVersion, "ruleVersion"),
    ruleMode: enumValue(input.ruleMode, RULE_MODES, "ruleMode"), matched: input.matched,
    riskScore: integer(input.riskScore, 0, 100, "riskScore"), riskLevel: enumValue(input.riskLevel, RISK_LEVELS, "riskLevel"),
    category: boundedString(input.category, "category"), action: boundedString(input.action, "action"),
    outcome: boundedString(input.outcome, "outcome"), kind: enumValue(input.kind, EVENT_KINDS, "kind"), dataset: boundedString(input.dataset, "dataset"),
    attackMappings: parseAttackMappings(input.attackMappings), matchedFactors: parseStringSet(input.matchedFactors, MAXIMUMS.matchedFactors, "matchedFactors"),
    riskFactors: parseRiskFactors(input.riskFactors), entityIds: parseEntityIds(input.entityIds), truthState: enumValue(input.truthState, TRUTH_STATES, "truthState"),
    providerQuality: {
      providerId: boundedString(provider.providerId, "providerQuality.providerId"), providerState: enumValue(provider.providerState, PROVIDER_STATES, "providerQuality.providerState"),
      collectionMode: enumValue(provider.collectionMode, COLLECTION_MODES, "providerQuality.collectionMode"), coverage: enumValue(provider.coverage, COVERAGE_STATES, "providerQuality.coverage"),
      coverageScope: boundedString(provider.coverageScope, "providerQuality.coverageScope"), lossCounter: integer(provider.lossCounter, 0, Number.MAX_SAFE_INTEGER, "providerQuality.lossCounter"),
      restartCounter: integer(provider.restartCounter, 0, Number.MAX_SAFE_INTEGER, "providerQuality.restartCounter"),
      ...(provider.qualityObservedAt === undefined ? {} : { qualityObservedAt: boundedString(provider.qualityObservedAt, "providerQuality.qualityObservedAt") }),
    },
    observationTime: boundedString(input.observationTime, "observationTime"), completeness: enumValue(input.completeness, COMPLETENESS_STATES, "completeness"),
    missingEvidence, privacyBoundary: boundedString(input.privacyBoundary, "privacyBoundary"),
    screenshotEvidenceIds: parseStringSet(input.screenshotEvidenceIds, MAXIMUMS.screenshotEvidenceIds, "screenshotEvidenceIds"),
  };
}
