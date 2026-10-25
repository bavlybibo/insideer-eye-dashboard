#!/usr/bin/env node

import assert from "node:assert/strict";
import fs from "node:fs";
import process from "node:process";

import postgres from "postgres";

import {
  calculateDetectionEvidenceV1Id,
  calculateDetectionEvidenceV1Sha256,
} from "../../src/lib/detection-evidence-v1.ts";
import { bindDetectionEvidenceV1Group } from "../../src/lib/detection-evidence-binding.ts";

try {
  process.loadEnvFile?.(".env.local");
} catch {}

const scope = {
  tenantId: "tenant_insideer_demo",
  organizationId: "org_finco_demo",
  environmentId: "env_production",
};
const agentId = "sd1_agent_02";
const deviceId = "sd1_device_02";
const fingerprintSha256 = "d".repeat(64);
const certificateSerial = "fefd2002";
const credentialId = "agent_device_cred_fed2002fed2002fed2002fed2002fe";
const runTag = Date.now().toString(36);
const exactResponseCapabilities = [
  "safe_commands",
  "typed_containment_commands",
  "response_center",
  "process_tree_response",
  "realtime_command_wait_v1",
];

const databaseUrl = process.env.MODERN_EVIDENCE_QA_DATABASE_URL;
const baseUrl = process.env.MODERN_EVIDENCE_QA_BASE_URL ?? "http://127.0.0.1:3104";
const proxySecret = process.env.TRUST_PROXY_SHARED_SECRET;
if (!databaseUrl) throw new Error("MODERN_EVIDENCE_QA_DATABASE_URL is required.");
if (!proxySecret || proxySecret.length < 32)
  throw new Error("TRUST_PROXY_SHARED_SECRET must contain at least 32 characters.");
const parsedDatabaseUrl = new URL(databaseUrl);
if (!["localhost", "127.0.0.1", "::1"].includes(parsedDatabaseUrl.hostname)) {
  throw new Error("The modern-evidence QA database must use a loopback host.");
}

const fixture = JSON.parse(
  fs.readFileSync(new URL("../../tests/unit/agent-detection-evidence-v1.fixture.json", import.meta.url), "utf8"),
);
const sql = postgres(databaseUrl, { max: 1, connect_timeout: 5, idle_timeout: 2 });

function iso(minutesAgo) {
  return new Date(Date.now() - minutesAgo * 60_000).toISOString();
}

function clone(value) {
  return structuredClone(value);
}

function canonicalEvidence({ key, index, mutate }) {
  const evidence = clone(fixture);
  evidence.createdAt = iso(25 - index * 3);
  evidence.observationTime = iso(26 - index * 3);
  evidence.providerQuality.qualityObservedAt = iso(27 - index * 3);
  evidence.sourceEventId = `fe_sd2_source_${key}_${runTag}`;
  evidence.agentSessionId = "fe_sd2_agent_session_01";
  evidence.sourceSequenceNumber = 91_000 + index * 10;
  evidence.causalityId = `fe_sd2_cause_${key}_${runTag}`;
  evidence.ruleId = `FE-SD2-${String(index + 1).padStart(3, "0")}`;
  evidence.ruleVersion = "2026.09-fe-sd2";
  evidence.entityIds = [
    { kind: "device", id: deviceId },
    { kind: "process", id: `fe_sd2_process_${key}` },
  ];
  mutate?.(evidence);
  evidence.contentSha256 = "0".repeat(64);
  evidence.evidenceId = calculateDetectionEvidenceV1Id(evidence);
  evidence.contentSha256 = calculateDetectionEvidenceV1Sha256(evidence);
  return evidence;
}

const scenarios = [
  {
    key: "verified_complete",
    title: "Verified encoded PowerShell execution",
    evidence: canonicalEvidence({ key: "verified_complete", index: 0 }),
  },
  {
    key: "verified_partial",
    title: "Partial provider coverage for signed process drift",
    evidence: canonicalEvidence({
      key: "verified_partial",
      index: 1,
      mutate(evidence) {
        evidence.providerQuality.coverage = "partial";
        evidence.completeness = "partial";
        evidence.missingEvidence = ["coverage_partial"];
        evidence.riskScore = 77;
        evidence.riskLevel = "elevated";
      },
    }),
  },
  {
    key: "provider_degraded",
    title: "Provider degradation during process detection",
    evidence: canonicalEvidence({
      key: "provider_degraded",
      index: 2,
      mutate(evidence) {
        evidence.providerQuality.providerState = "degraded";
        evidence.providerQuality.lossCounter = 3;
        evidence.providerQuality.restartCounter = 1;
        evidence.completeness = "provider_limited";
        evidence.missingEvidence = ["provider_degraded", "provider_loss_recorded", "provider_restart_recorded"];
        evidence.riskScore = 84;
        evidence.riskLevel = "high";
      },
    }),
  },
  {
    key: "simulated",
    title: "Simulated credential access exercise",
    evidence: canonicalEvidence({
      key: "simulated",
      index: 3,
      mutate(evidence) {
        evidence.truthState = "simulated";
        evidence.providerQuality.collectionMode = "simulated";
        evidence.completeness = "simulated";
        evidence.missingEvidence = ["simulated_source"];
        evidence.riskScore = 65;
        evidence.riskLevel = "elevated";
      },
    }),
  },
];

function transportGroup(scenario, index) {
  const { evidence, key, title } = scenario;
  const processEntityId = `fe_sd2_process_${key}`;
  const base = {
    ...scope,
    schemaVersion: "1.0",
    agentSessionId: evidence.agentSessionId,
    sourceSequenceNumber: evidence.sourceSequenceNumber,
    deviceId,
    source: "insideer-eye-endpoint-agent",
    severity: evidence.riskLevel === "critical" ? "critical" : evidence.riskLevel === "high" ? "high" : "medium",
    privacyClassification: "operational",
    truthState: evidence.truthState,
    correlationId: `fe_sd2_correlation_${key}`,
    confidence: 92,
    entityIds: { device: deviceId, process: processEntityId },
    causality: { id: evidence.causalityId, depth: 0, signalCount: 1, distinctCategories: 1 },
    process: {
      entityId: processEntityId,
      processInstanceKey: `fe_sd2_instance_${key}`,
      name: "powershell.exe",
      pid: 6_200 + index,
      startedAtEpochSeconds: 1_790_000_000 + index,
      parentName: "winword.exe",
      signatureStatus: "valid",
      publisher: "Microsoft Corporation",
      foreground: true,
    },
    userId: `fe.sd2.${index + 1}@finco.example`,
    ...(evidence.truthState === "simulated" ? { simulatedScenarioId: "fe_sd2_modern_evidence_simulation" } : {}),
  };
  const sourceEvent = {
    ...base,
    eventId: evidence.sourceEventId,
    transportSequence: 92_000 + index * 10,
    occurredAt: evidence.observationTime,
    eventType: "process_start",
    normalized: {
      category: evidence.category,
      action: evidence.action,
      outcome: evidence.outcome,
      kind: evidence.kind,
      producer: "insideer-eye-agent",
      dataset: evidence.dataset,
    },
    metadata: {},
  };
  const identity = evidence.contentSha256.slice(0, 32);
  const evidenceEvent = {
    ...base,
    eventId: `evidence_evt_${identity}`,
    transportSequence: sourceEvent.transportSequence + 1,
    occurredAt: evidence.createdAt,
    eventType: "detection_evidence",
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
    ...base,
    eventId: `alert_evt_${identity}`,
    transportSequence: sourceEvent.transportSequence + 2,
    occurredAt: evidence.createdAt,
    eventType: "alert_raised",
    normalized: {
      category: "detection",
      action: "alert",
      outcome: "success",
      kind: "finding",
      producer: "insideer-eye-agent",
      dataset: "endpoint.detection",
    },
    causality: { ...sourceEvent.causality, parentEventId: sourceEvent.eventId },
    mitre: evidence.attackMappings,
    metadata: {
      fixtureLabel: "FE-SD2 DISPOSABLE MODERN EVIDENCE QA",
      alertTitle: title,
      alertCategory: "behavioral_detection",
      alertFingerprint: `fe_sd2_modern_${key}`,
      detectionEvidenceId: evidence.evidenceId,
      detectionEvidenceContentSha256: evidence.contentSha256,
      detectionEvidenceCompleteness: evidence.completeness,
      ruleId: evidence.ruleId,
      ruleVersion: evidence.ruleVersion,
    },
  };
  return [sourceEvent, evidenceEvent, alertEvent];
}

async function prepareIdentity() {
  await sql.begin(async (tx) => {
    await tx`select set_config('app.tenant_id', ${scope.tenantId}, true)`;
    await tx`select set_config('app.organization_id', ${scope.organizationId}, true)`;
    await tx`select set_config('app.environment_id', ${scope.environmentId}, true)`;
    const rows = await tx`select record from managed_agents where id=${agentId} and device_id=${deviceId} limit 1`;
    assert.ok(rows[0], "The ordinary visual QA Agent fixture is missing.");
    const record = rows[0].record;
    const capabilities = [...new Set([...(record.capabilities ?? []), ...exactResponseCapabilities])];
    record.capabilities = capabilities;
    record.updatedAt = new Date().toISOString();
    await tx`update managed_agents set capabilities=${tx.json(capabilities)},record=${tx.json(record)},updated_at=now() where id=${agentId}`;

    const credential = {
      id: credentialId,
      agentId,
      deviceId,
      ...scope,
      fingerprintSha256,
      certificateSerial,
      status: "active",
      issuedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      protocolCapabilities: ["agent-api-v1"],
    };
    await tx`
      insert into agent_device_credentials
        (id,agent_id,device_id,tenant_id,organization_id,environment_id,fingerprint_sha256,certificate_serial,status,expires_at,protocol_capabilities,record)
      values
        (${credential.id},${agentId},${deviceId},${scope.tenantId},${scope.organizationId},${scope.environmentId},${fingerprintSha256},${certificateSerial},'active',${credential.expiresAt},${credential.protocolCapabilities},${tx.json(credential)})
      on conflict (fingerprint_sha256) do update set status='active',expires_at=excluded.expires_at,record=excluded.record`;

    await tx`
      insert into agent_policy_overrides
        (tenant_id,organization_id,environment_id,policy_id,version,risk,dashboard_controls,updated_by)
      values
        (${scope.tenantId},${scope.organizationId},${scope.environmentId},${record.policyId},1,${tx.json({})},${tx.json({ allowTerminateProcess: true })},'fe-sd2-modern-evidence-qa')
      on conflict (tenant_id,organization_id,environment_id,policy_id) do update
      set version=agent_policy_overrides.version+1,
          dashboard_controls=agent_policy_overrides.dashboard_controls || excluded.dashboard_controls,
          updated_by=excluded.updated_by,
          updated_at=now()`;
  });
}

async function submit(events, batchId) {
  const response = await fetch(`${baseUrl}/api/agent/v1/events/batch`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-insideer-proxy-secret": proxySecret,
      "x-insideer-mtls-verified": "SUCCESS",
      "x-insideer-client-cert-fingerprint": fingerprintSha256,
      "x-insideer-client-cert-serial": certificateSerial,
      "x-agent-device-id": deviceId,
      "x-agent-tenant-id": scope.tenantId,
      "x-agent-environment-id": scope.environmentId,
    },
    body: JSON.stringify({ schemaVersion: "1.0", batchId, observedAt: new Date().toISOString(), events }),
  });
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body));
  return body.data;
}

async function verifyPersistence() {
  return sql.begin(async (tx) => {
    await tx`select set_config('app.tenant_id', ${scope.tenantId}, true)`;
    await tx`select set_config('app.organization_id', ${scope.organizationId}, true)`;
    await tx`select set_config('app.environment_id', ${scope.environmentId}, true)`;
    const rows = await tx`
      select evidence_id,integrity_state,completeness,truth_state,provider_state,missing_evidence,
             source_event_id,evidence_event_id,alert_event_id,content_sha256
      from detection_evidence_v1
      where evidence_id in ${sql(scenarios.map((scenario) => scenario.evidence.evidenceId))}
      order by evidence_id`;
    assert.equal(rows.length, scenarios.length);
    for (const scenario of scenarios) {
      const row = rows.find((candidate) => candidate.evidence_id === scenario.evidence.evidenceId);
      assert.ok(row, `${scenario.key} evidence was not persisted.`);
      assert.equal(row.integrity_state, "verified");
      assert.equal(row.completeness, scenario.evidence.completeness);
      assert.equal(row.truth_state, scenario.evidence.truthState);
      assert.equal(row.content_sha256, scenario.evidence.contentSha256);
      assert.deepEqual(row.missing_evidence, scenario.evidence.missingEvidence);
      assert.equal(row.source_event_id, scenario.evidence.sourceEventId);
      assert.ok(row.evidence_event_id.startsWith("evidence_evt_"));
      assert.ok(row.alert_event_id.startsWith("alert_evt_"));
    }
    return rows;
  });
}

async function main() {
  await prepareIdentity();
  for (const [index, scenario] of scenarios.entries()) {
    const [sourceEvent, evidenceEvent, alertEvent] = transportGroup(scenario, index);
    bindDetectionEvidenceV1Group({
      authenticatedScope: { ...scope, agentId, deviceId },
      sourceEvent,
      evidenceEvent,
      alertEvent,
      ingestedAt: new Date().toISOString(),
    });
  }
  const canonicalEvents = scenarios.flatMap(transportGroup);
  const accepted = await submit(canonicalEvents, `fe_sd2_modern_${Date.now()}`);
  assert.equal(accepted.accepted, canonicalEvents.length, JSON.stringify(accepted.outcomes, null, 2));
  assert.equal(accepted.rejected, 0, JSON.stringify(accepted.outcomes, null, 2));

  const invalidScenario = {
    key: "integrity_failure",
    title: "Rejected integrity probe",
    evidence: canonicalEvidence({ key: "integrity_failure", index: 4 }),
  };
  const invalidEvents = transportGroup(invalidScenario, 4);
  invalidEvents[1].detectionEvidence.riskScore -= 1;
  const invalid = await submit(invalidEvents, `fe_sd2_invalid_${Date.now()}`);
  assert.ok(invalid.outcomes.some((outcome) => outcome.code === "EVENT_CONTRACT_REJECTED"));
  assert.ok(invalid.outcomes.some((outcome) => outcome.code === "DETECTION_EVIDENCE_GROUP_INCOMPLETE"));

  const unavailableScenario = {
    key: "expected_unavailable",
    title: "Evidence expected but unavailable probe",
    evidence: canonicalEvidence({ key: "expected_unavailable", index: 5 }),
  };
  const unavailableEvents = transportGroup(unavailableScenario, 5);
  const unavailable = await submit([unavailableEvents[0], unavailableEvents[2]], `fe_sd2_unavailable_${Date.now()}`);
  assert.ok(unavailable.outcomes.some((outcome) => outcome.code === "DETECTION_EVIDENCE_GROUP_INCOMPLETE"));

  const rows = await verifyPersistence();
  const rejectedIds = [invalidScenario.evidence.evidenceId, unavailableScenario.evidence.evidenceId];
  const rejectedRows = await sql.begin(async (tx) => {
    await tx`select set_config('app.tenant_id', ${scope.tenantId}, true)`;
    await tx`select set_config('app.organization_id', ${scope.organizationId}, true)`;
    await tx`select set_config('app.environment_id', ${scope.environmentId}, true)`;
    return tx`select evidence_id from detection_evidence_v1 where evidence_id in ${sql(rejectedIds)}`;
  });
  assert.equal(rejectedRows.length, 0);

  console.log(
    JSON.stringify(
      {
        status: "PASS",
        canonicalIngestion: {
          groupsAccepted: scenarios.length,
          eventsAccepted: accepted.accepted,
          immutableRowsVerified: rows.length,
          scenarios: scenarios.map(({ key, evidence }) => ({
            key,
            integrity: "verified",
            completeness: evidence.completeness,
            truthState: evidence.truthState,
          })),
        },
        failClosedProbes: {
          hashMismatchPersistedAsTrusted: false,
          expectedWithoutEvidencePersisted: false,
          integrityOutcomeCodes: [...new Set(invalid.outcomes.map((outcome) => outcome.code).filter(Boolean))],
          unavailableOutcomeCodes: [...new Set(unavailable.outcomes.map((outcome) => outcome.code).filter(Boolean))],
        },
      },
      null,
      2,
    ),
  );
}

try {
  await main();
} finally {
  await sql.end({ timeout: 2 });
}
