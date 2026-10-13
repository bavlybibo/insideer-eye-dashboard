import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import {
  buildOperationalAlertEvidenceSummary,
  commandReceiptPresentation,
  completenessPresentation,
  evidenceAvailabilityForAlert,
  integrityPresentation,
  providerTruthPresentation,
} from "../../src/features/alerts/detection-evidence-view-model.ts";
import { calculateDetectionEvidenceV1Sha256 } from "../../src/lib/detection-evidence-v1.ts";
import { exactProcessInstanceTargetFromObservation } from "../../src/lib/agents/exact-process-instance.ts";

const fixture = JSON.parse(fs.readFileSync("tests/unit/agent-detection-evidence-v1.fixture.json", "utf8"));
const detailSource = [
  "src/app/(platform)/alerts/[fingerprint]/page.tsx",
  "src/features/alerts/alert-detail-primitives.tsx",
  "src/features/alerts/alert-evidence-sections.tsx",
  "src/features/alerts/alert-operational-sections.tsx",
]
  .map((path) => fs.readFileSync(path, "utf8"))
  .join("\n");
const responseSource = fs.readFileSync("src/features/alerts/alert-exact-instance-response.tsx", "utf8");
const queueSource = ["src/features/alerts/alerts-workspace.tsx", "src/features/alerts/alerts-queue-table.tsx"]
  .map((path) => fs.readFileSync(path, "utf8"))
  .join("\n");
const alertServiceSource = fs.readFileSync("src/services/operational-alert.service.ts", "utf8");

function model(overrides = {}) {
  const evidence = {
    tenantId: "tenant_phase8",
    organizationId: "organization_phase8",
    environmentId: "environment_phase8",
    evidenceEventId: "evidence_event",
    alertEventId: "alert_event",
    integrityState: "verified",
    ingestedAt: "2026-09-24T12:00:00Z",
    ...structuredClone(fixture),
    ...overrides,
  };
  return {
    evidence,
    sourceEvent: {
      eventId: evidence.sourceEventId,
      process: { name: "powershell.exe", pid: 4321, startedAtEpochSeconds: 1_800_000_000 },
    },
    alert: { eventId: evidence.alertEventId },
    governedArtifactIds: evidence.screenshotEvidenceIds,
  };
}

function command(overrides = {}) {
  return {
    id: "cmd_phase8",
    commandType: "terminate_process",
    state: "completed",
    parameters: { pid: 4321, startedAtEpochSeconds: 1_800_000_000 },
    agentResult: { executionReceipt: { targetVerified: true, verificationState: "exact_target_verified" } },
    ...overrides,
  };
}

test("1. verified evidence renders verified", () => {
  assert.deepEqual(integrityPresentation("verified"), { label: "Verified", tone: "success" });
});

test("2. unverified evidence never renders verified", () => {
  assert.notEqual(integrityPresentation("unverified").label, "Verified");
  assert.notEqual(integrityPresentation("unverified").tone, "success");
});

test("3. hash mismatch renders a non-success state", () => {
  assert.deepEqual(integrityPresentation("mismatch"), { label: "Integrity mismatch", tone: "danger" });
});

test("4. unsupported schema renders unsupported", () => {
  assert.equal(integrityPresentation("unsupported").label, "Unsupported schema");
  assert.notEqual(integrityPresentation("unsupported").tone, "success");
});

test("5. complete evidence renders complete", () => {
  assert.deepEqual(completenessPresentation("complete"), { label: "Complete", tone: "success" });
});

test("6. partial evidence renders partial", () => {
  assert.deepEqual(completenessPresentation("partial"), { label: "Partial", tone: "warning" });
});

test("7. degraded provider truth stays degraded", () => {
  const result = providerTruthPresentation("provider_observed", "degraded");
  assert.match(result.label, /degraded/);
  assert.equal(result.tone, "warning");
});

test("8. simulated evidence is clearly simulated", () => {
  assert.deepEqual(providerTruthPresentation("simulated", "active"), { label: "Simulated / demo", tone: "info" });
  assert.equal(completenessPresentation("simulated").label, "Simulated");
});

test("9. typed missing reasons are visible", () => {
  assert.match(detailSource, /missingEvidence\.map/);
  assert.match(detailSource, /reason\.replaceAll/);
});

test("10. frozen provider snapshot is displayed", () => {
  assert.match(detailSource, /Frozen provider truth/);
  assert.match(detailSource, /providerQuality\.lossCounter/);
  assert.match(detailSource, /providerQuality\.restartCounter/);
});

test("11. current sensor state cannot replace historical truth", () => {
  assert.match(detailSource, /Current sensor state/);
  assert.match(detailSource, /never replaces the frozen detection-time snapshot/);
});

test("12. ATT&CK fields come from typed evidence", () => {
  const summary = buildOperationalAlertEvidenceSummary(model());
  assert.deepEqual(
    summary.attackTechniqueIds,
    fixture.attackMappings.map((mapping) => mapping.techniqueId),
  );
  assert.doesNotMatch(detailSource, /event\.mitre/);
});

test("13. risk and matched factors render from typed evidence", () => {
  assert.match(detailSource, /model\.evidence\.matchedFactors/);
  assert.match(detailSource, /model\.evidence\.riskFactors/);
  assert.match(detailSource, /model\.evidence\.riskScore/);
});

test("14. supporting source events remain accessible", () => {
  assert.match(detailSource, /Supporting source evidence/);
  assert.match(detailSource, /<DataTable\s+ariaLabel="Supporting source evidence"/);
});

test("15. legacy alert renders without fabricated evidence", () => {
  assert.equal(evidenceAvailabilityForAlert({ eventType: "alert_raised", metadata: {} }), "legacy");
  assert.match(detailSource, /Structured DetectionEvidenceV1 unavailable for this historical alert/);
});

test("16. missing structured evidence is distinct from zero evidence", () => {
  assert.equal(
    evidenceAvailabilityForAlert({ eventType: "alert_raised", metadata: { detectionEvidenceId: "det_ev_missing" } }),
    "expected_unavailable",
  );
  assert.match(detailSource, /Structured evidence expected but unavailable/);
  assert.doesNotMatch(detailSource, /0 structured evidence/);
});

test("17. exact-instance terminate remains disabled without start time", () => {
  assert.equal(exactProcessInstanceTargetFromObservation([{ pid: 4321 }], 4321), undefined);
  assert.match(responseSource, /disabled={!actionable \|\| pending}/);
});

test("18. valid exact-instance target remains actionable subject to policy", () => {
  assert.deepEqual(
    exactProcessInstanceTargetFromObservation([{ pid: 4321, startedAtEpochSeconds: 1_800_000_000 }], 4321),
    { pid: 4321, startedAtEpochSeconds: 1_800_000_000 },
  );
  assert.match(responseSource, /currentTargetObserved && capabilityReady && policyEnabled && canCommand/);
});

test("19. historical PID-only records remain read-only and non-authoritative", () => {
  assert.match(responseSource, /PID-only response is read-only/);
  assert.doesNotMatch(responseSource, /startedAtEpochSeconds.*onChange/);
});

test("20. response mismatch and failure render non-success truth", () => {
  const mismatch = commandReceiptPresentation(
    command({ agentResult: { executionReceipt: { targetVerified: false, verificationState: "mismatch" } } }),
  );
  assert.equal(mismatch.tone, "danger");
  assert.equal(commandReceiptPresentation(command({ state: "failed" })).tone, "danger");
});

test("21. keyboard navigation reaches evidence sections and actions", () => {
  assert.match(detailSource, /tabIndex={-1}/);
  assert.match(responseSource, /<Button[^>]+onClick/);
  assert.match(detailSource, /aria-labelledby/);
});

test("22. narrow viewport keeps critical evidence truth visible", () => {
  assert.match(detailSource, /sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7/);
  assert.match(queueSource, /priority: "primary"/);
  assert.doesNotMatch(detailSource, /hidden[^\n]*(Integrity|Completeness|Provider truth)/);
});

test("23. arbitrary telemetry metadata never becomes evidence authority", () => {
  assert.match(alertServiceSource, /listAlertDetectionEvidenceReadModels/);
  assert.doesNotMatch(alertServiceSource, /metadata\.(ruleId|riskScore|attackMappings|providerQuality|completeness)/);
  assert.match(detailSource, /No evidence authority has been inferred from telemetry metadata/);
});

test("24. D1 exact target remains PID plus immutable observed start", () => {
  assert.match(
    responseSource,
    /parameters: { pid: target\.pid, startedAtEpochSeconds: target\.startedAtEpochSeconds }/,
  );
  assert.match(responseSource, /No manual target editing/);
});

test("25. D2 contract fixture keeps the exact cross-language hash", () => {
  assert.equal(
    calculateDetectionEvidenceV1Sha256(fixture),
    "848c2aaaafc64abc8e5fd5fcc38bc295be9101b61fca6f827512d793e8582099",
  );
});
