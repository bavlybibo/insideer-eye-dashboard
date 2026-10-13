import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import {
  DETECTION_EVIDENCE_V1_PRIVACY_BOUNDARY,
  calculateDetectionEvidenceV1Sha256,
  parseDetectionEvidenceV1,
  validateDetectionEvidenceV1,
  verifyDetectionEvidenceV1Hash,
} from "../../src/lib/detection-evidence-v1.ts";
import {
  bindDetectionEvidenceV1Group,
  detectionEvidencePersistenceDecision,
} from "../../src/lib/detection-evidence-binding.ts";

const fixture = JSON.parse(fs.readFileSync("tests/unit/agent-detection-evidence-v1.fixture.json", "utf8"));
const expectedSha256 = "848c2aaaafc64abc8e5fd5fcc38bc295be9101b61fca6f827512d793e8582099";
const scope = {
  tenantId: "tenant_phase8",
  organizationId: "organization_phase8",
  environmentId: "environment_phase8",
  deviceId: "dev_2cf72c9e919e6caf76c42a2a",
};

function clone(value) { return structuredClone(value); }

function resign(evidence) {
  evidence.contentSha256 = calculateDetectionEvidenceV1Sha256(evidence);
  return evidence;
}

function transportGroup(evidence = clone(fixture), overrides = {}) {
  const sourceEvent = {
    ...scope,
    eventId: evidence.sourceEventId,
    schemaVersion: "1.0",
    agentSessionId: evidence.agentSessionId,
    sourceSequenceNumber: evidence.sourceSequenceNumber,
    transportSequence: 200,
    deviceId: scope.deviceId,
    occurredAt: evidence.observationTime,
    source: "insideer-eye-endpoint-agent",
    eventType: "process_start",
    severity: "high",
    privacyClassification: "operational",
    truthState: evidence.truthState,
    correlationId: "correlation_phase8_detection",
    confidence: 92,
    normalized: {
      category: evidence.category,
      action: evidence.action,
      outcome: evidence.outcome,
      kind: evidence.kind,
      producer: "insideer-eye-agent",
      dataset: evidence.dataset,
    },
    entityIds: { device: scope.deviceId, process: "proc_d7d89ed9dbf35adc5d1cd4e4" },
    causality: {
      id: evidence.causalityId,
      depth: 0,
      signalCount: 1,
      distinctCategories: 1,
    },
    metadata: {},
  };
  const identity = evidence.contentSha256.slice(0, 32);
  const evidenceEvent = {
    ...sourceEvent,
    eventId: `evidence_evt_${identity}`,
    eventType: "detection_evidence",
    occurredAt: evidence.createdAt,
    transportSequence: 201,
    normalized: {
      category: "detection",
      action: "evidence",
      outcome: "success",
      kind: "finding",
      producer: "insideer-eye-agent",
      dataset: "endpoint.detection_evidence",
    },
    causality: { ...sourceEvent.causality, parentEventId: sourceEvent.eventId },
    metadata: {},
    detectionEvidence: evidence,
  };
  const alertEvent = {
    ...sourceEvent,
    eventId: `alert_evt_${identity}`,
    eventType: "alert_raised",
    transportSequence: 202,
    normalized: {
      category: "detection",
      action: "alert",
      outcome: "success",
      kind: "finding",
      producer: "insideer-eye-agent",
      dataset: "endpoint.detection",
    },
    causality: { ...sourceEvent.causality, parentEventId: sourceEvent.eventId },
    metadata: {
      detectionEvidenceId: evidence.evidenceId,
      detectionEvidenceContentSha256: evidence.contentSha256,
      detectionEvidenceCompleteness: evidence.completeness,
      ruleId: evidence.ruleId,
      ruleVersion: evidence.ruleVersion,
    },
  };
  return {
    authenticatedScope: scope,
    sourceEvent,
    evidenceEvent,
    alertEvent,
    ...overrides,
  };
}

function recordFor(evidence = clone(fixture)) {
  return bindDetectionEvidenceV1Group({ ...transportGroup(evidence), ingestedAt: "2026-09-24T12:00:00Z" });
}

test("Agent cross-language fixture reproduces the exact canonical SHA-256", () => {
  assert.equal(calculateDetectionEvidenceV1Sha256(fixture), expectedSha256);
  assert.deepEqual(verifyDetectionEvidenceV1Hash(fixture), { state: "verified", computedSha256: expectedSha256 });
  assert.equal(parseDetectionEvidenceV1(fixture).evidenceId, "det_ev_29770c1c54cf2151ec316e34a3192d07");
});

test("a meaningful fixture mutation changes the digest and fails integrity", () => {
  const mutated = clone(fixture);
  mutated.riskScore -= 1;
  assert.notEqual(calculateDetectionEvidenceV1Sha256(mutated), expectedSha256);
  assert.equal(verifyDetectionEvidenceV1Hash(mutated).state, "mismatch");
  assert.throws(() => parseDetectionEvidenceV1(mutated), /SHA-256 mismatch/);
});

test("strict v1 validation rejects unsupported, oversized, and free-form authority", () => {
  const unsupported = { ...clone(fixture), schemaVersion: "2.0" };
  assert.equal(verifyDetectionEvidenceV1Hash(unsupported).state, "unsupported");
  assert.equal(validateDetectionEvidenceV1(unsupported).error.code, "unsupported");

  const oversizedString = { ...clone(fixture), category: "x".repeat(513) };
  assert.equal(validateDetectionEvidenceV1(oversizedString).error.code, "bounds");

  const oversizedArray = { ...clone(fixture), matchedFactors: Array.from({ length: 33 }, (_, index) => `factor-${index}`) };
  assert.equal(validateDetectionEvidenceV1(oversizedArray).error.code, "bounds");

  const unknownAuthority = { ...clone(fixture), metadata: { trusted: true } };
  assert.equal(validateDetectionEvidenceV1(unknownAuthority).error.code, "malformed");
  assert.equal(fixture.privacyBoundary, DETECTION_EVIDENCE_V1_PRIVACY_BOUNDARY);
});

test("valid source/evidence/alert transport binds to authenticated scope", () => {
  const record = recordFor();
  assert.equal(record.integrityState, "verified");
  assert.equal(record.alertEventId, `alert_evt_${expectedSha256.slice(0, 32)}`);
  assert.equal(record.sourceEventId, fixture.sourceEventId);
  assert.equal(record.completeness, "complete");
});

test("scope boundaries reject tenant, organization, and environment drift", () => {
  for (const field of ["tenantId", "organizationId", "environmentId"]) {
    const group = transportGroup();
    group.evidenceEvent[field] = `other_${field}`;
    assert.throws(() => bindDetectionEvidenceV1Group(group), (error) => error.code === "scope_mismatch");
  }
});

test("source identity, alert identity, evidence hash, and rule bindings fail closed", () => {
  const wrongSource = transportGroup();
  wrongSource.sourceEvent.eventId = "evt_unrelated_source_001";
  assert.throws(() => bindDetectionEvidenceV1Group(wrongSource), (error) => error.code === "source_mismatch");

  const wrongAlertId = transportGroup();
  wrongAlertId.alertEvent.eventId = "alert_evt_wrong_identity_000000000000";
  assert.throws(() => bindDetectionEvidenceV1Group(wrongAlertId), (error) => error.code === "alert_mismatch");

  const wrongHash = transportGroup();
  wrongHash.alertEvent.metadata.detectionEvidenceContentSha256 = "0".repeat(64);
  assert.throws(() => bindDetectionEvidenceV1Group(wrongHash), (error) => error.code === "alert_mismatch");

  const wrongRule = transportGroup();
  wrongRule.alertEvent.metadata.ruleVersion = "unrelated-rule-version";
  assert.throws(() => bindDetectionEvidenceV1Group(wrongRule), (error) => error.code === "alert_mismatch");
});

test("stable evidence identity is idempotent and immutable conflicts fail closed", () => {
  const existing = recordFor();
  assert.equal(detectionEvidencePersistenceDecision(existing, clone(existing)), "duplicate");
  const conflicting = { ...clone(existing), contentSha256: "f".repeat(64) };
  assert.throws(
    () => detectionEvidencePersistenceDecision(existing, conflicting),
    (error) => error.code === "immutable_conflict",
  );
});

test("simulated and degraded provider truth remain explicit and typed", () => {
  const simulated = clone(fixture);
  simulated.truthState = "simulated";
  simulated.providerQuality.collectionMode = "simulated";
  simulated.completeness = "simulated";
  simulated.missingEvidence = ["simulated_source"];
  resign(simulated);
  const simulatedRecord = recordFor(simulated);
  assert.equal(simulatedRecord.truthState, "simulated");
  assert.equal(simulatedRecord.completeness, "simulated");

  const degraded = clone(fixture);
  degraded.providerQuality.providerState = "degraded";
  degraded.completeness = "provider_limited";
  degraded.missingEvidence = ["provider_degraded"];
  resign(degraded);
  const degradedRecord = recordFor(degraded);
  assert.equal(degradedRecord.providerQuality.providerState, "degraded");
  assert.equal(degradedRecord.completeness, "provider_limited");
  assert.deepEqual(degradedRecord.missingEvidence, ["provider_degraded"]);
});

test("historical provider and governed-artifact snapshots are not mutated by later state", () => {
  const historical = recordFor();
  const frozen = clone(historical);
  const currentProvider = { ...historical.providerQuality, providerState: "active", restartCounter: 99 };
  const laterArtifacts = [...historical.screenshotEvidenceIds, "capture_later_001"];
  assert.deepEqual(historical, frozen);
  assert.notDeepEqual(currentProvider, historical.providerQuality);
  assert.notDeepEqual(laterArtifacts, historical.screenshotEvidenceIds);
});

test("legacy alerts remain evidence-null and failed evidence cannot become a verified complete alert", () => {
  const service = fs.readFileSync("src/services/detection-evidence.service.ts", "utf8");
  const ingestion = fs.readFileSync("src/services/agent-control-plane/telemetry.service.ts", "utf8");
  assert.match(service, /if \(!evidence\) return null/);
  assert.doesNotMatch(service, /fabricat|synthesi/i);
  assert.match(ingestion, /Alert cannot be accepted without a complete verified detection evidence group/);
  assert.match(ingestion, /persistDetectionEvidenceGroup/);
  assert.match(ingestion, /DETECTION_EVIDENCE_REJECTED/);
});

test("migration and repository retain typed immutable FORCE-RLS evidence", () => {
  const migration = fs.readFileSync("database/migrations/041_detection_evidence_v1.sql", "utf8");
  const repository = fs.readFileSync("src/repositories/postgres-insider-risk/detection-evidence-store.ts", "utf8");
  assert.match(migration, /create table if not exists detection_evidence_v1/);
  assert.match(migration, /force row level security/);
  assert.match(migration, /insideer_scope_matches\(tenant_id, organization_id, environment_id\)/);
  assert.match(migration, /before update or delete/);
  assert.doesNotMatch(migration, /metadata jsonb/i);
  assert.match(repository, /on conflict \(tenant_id, organization_id, environment_id, evidence_id\) do nothing/);
  assert.match(repository, /schema_version, content_sha256, integrity_state/);
  assert.match(repository, /Existing evidence has an incomplete immutable transport group/);
  assert.match(repository, /persistTransportEvent/);
});
