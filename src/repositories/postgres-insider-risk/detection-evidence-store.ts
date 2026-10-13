import type { Sql } from "postgres";

import { DetectionEvidenceBindingError, detectionEvidencePersistenceDecision } from "@/lib/detection-evidence-binding";
import type {
  DetectionAttackMappingV1,
  DetectionEntityIdV1,
  DetectionEvidenceRecord,
  DetectionMissingEvidenceReason,
  DetectionRiskFactorV1,
} from "@/types/detection-evidence";
import type { DetectionEvidenceIngestionGroup } from "@/types/detection-evidence-integration";
import type { NormalizedTelemetryEvent } from "@/types/insider-risk";
import type { EntityScope } from "@/types/tenancy";

type DetectionEvidenceRow = {
  tenant_id: string;
  organization_id: string;
  environment_id: string;
  evidence_id: string;
  evidence_event_id: string;
  alert_event_id: string;
  schema_version: "1.0";
  content_sha256: string;
  integrity_state: "verified" | "unverified" | "mismatch" | "unsupported";
  source_event_id: string;
  agent_session_id: string | null;
  source_sequence_number: number | string | null;
  causality_id: string | null;
  rule_id: string;
  rule_version: string;
  rule_mode: "audit" | "warn" | "block";
  matched: boolean;
  risk_score: number;
  risk_level: DetectionEvidenceRecord["riskLevel"];
  category: string;
  action: string;
  outcome: string;
  kind: DetectionEvidenceRecord["kind"];
  dataset: string;
  attack_mappings: DetectionAttackMappingV1[];
  matched_factors: string[];
  risk_factors: DetectionRiskFactorV1[];
  entity_ids: DetectionEntityIdV1[];
  truth_state: DetectionEvidenceRecord["truthState"];
  provider_id: string;
  provider_state: DetectionEvidenceRecord["providerQuality"]["providerState"];
  collection_mode: DetectionEvidenceRecord["providerQuality"]["collectionMode"];
  coverage: DetectionEvidenceRecord["providerQuality"]["coverage"];
  coverage_scope: string;
  loss_counter: number | string;
  restart_counter: number | string;
  quality_observed_at: string | Date | null;
  observation_time: string | Date;
  completeness: DetectionEvidenceRecord["completeness"];
  missing_evidence: DetectionMissingEvidenceReason[];
  privacy_boundary: string;
  screenshot_evidence_ids: string[];
  evidence_created_at: string | Date;
  ingested_at: string | Date;
};

const detectionEvidenceColumns = `
  tenant_id, organization_id, environment_id, evidence_id, evidence_event_id, alert_event_id,
  schema_version, content_sha256, integrity_state, source_event_id, agent_session_id, source_sequence_number,
  causality_id, rule_id, rule_version, rule_mode, matched, risk_score, risk_level, category,
  action, outcome, kind, dataset, attack_mappings, matched_factors, risk_factors, entity_ids,
  truth_state, provider_id, provider_state, collection_mode, coverage, coverage_scope, loss_counter,
  restart_counter, quality_observed_at, observation_time, completeness, missing_evidence,
  privacy_boundary, screenshot_evidence_ids, evidence_created_at, ingested_at
`;

function iso(value: string | Date) {
  return new Date(value).toISOString();
}

function toDetectionEvidenceRecord(row: DetectionEvidenceRow): DetectionEvidenceRecord {
  if (row.integrity_state !== "verified") {
    throw new DetectionEvidenceBindingError(
      "immutable_conflict",
      `Trusted evidence ${row.evidence_id} is not verified.`,
    );
  }
  return {
    tenantId: row.tenant_id,
    organizationId: row.organization_id,
    environmentId: row.environment_id,
    evidenceId: row.evidence_id,
    evidenceEventId: row.evidence_event_id,
    alertEventId: row.alert_event_id,
    schemaVersion: row.schema_version,
    createdAt: iso(row.evidence_created_at),
    contentSha256: row.content_sha256,
    sourceEventId: row.source_event_id,
    agentSessionId: row.agent_session_id ?? undefined,
    sourceSequenceNumber: row.source_sequence_number === null ? undefined : Number(row.source_sequence_number),
    causalityId: row.causality_id ?? undefined,
    ruleId: row.rule_id,
    ruleVersion: row.rule_version,
    ruleMode: row.rule_mode,
    matched: row.matched,
    riskScore: Number(row.risk_score),
    riskLevel: row.risk_level,
    category: row.category,
    action: row.action,
    outcome: row.outcome,
    kind: row.kind,
    dataset: row.dataset,
    attackMappings: row.attack_mappings,
    matchedFactors: row.matched_factors,
    riskFactors: row.risk_factors,
    entityIds: row.entity_ids,
    truthState: row.truth_state,
    providerQuality: {
      providerId: row.provider_id,
      providerState: row.provider_state,
      collectionMode: row.collection_mode,
      coverage: row.coverage,
      coverageScope: row.coverage_scope,
      lossCounter: Number(row.loss_counter),
      restartCounter: Number(row.restart_counter),
      qualityObservedAt: row.quality_observed_at ? iso(row.quality_observed_at) : undefined,
    },
    observationTime: iso(row.observation_time),
    completeness: row.completeness,
    missingEvidence: row.missing_evidence,
    privacyBoundary: row.privacy_boundary,
    screenshotEvidenceIds: row.screenshot_evidence_ids,
    integrityState: "verified",
    ingestedAt: iso(row.ingested_at),
  };
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function immutableEvent(event: NormalizedTelemetryEvent) {
  const { ingestedAt: _ingestedAt, ...immutable } = event;
  return immutable;
}

async function persistTransportEvent(sql: Sql, event: NormalizedTelemetryEvent) {
  const inserted = await sql<{ record: NormalizedTelemetryEvent }[]>`
    insert into telemetry_events (
      id, tenant_id, organization_id, environment_id, event_type,
      occurred_at, truth_state, simulated_scenario_id, record
    ) values (
      ${event.eventId}, ${event.tenantId}, ${event.organizationId}, ${event.environmentId},
      ${event.eventType}, ${event.occurredAt}, ${event.truthState},
      ${event.simulatedScenarioId ?? null}, ${sql.json(event)}
    )
    on conflict (tenant_id, id) do nothing
    returning record
  `;
  if (!inserted[0]) {
    const existing = await sql<{ record: NormalizedTelemetryEvent }[]>`
      select record from telemetry_events
      where tenant_id=${event.tenantId} and organization_id=${event.organizationId}
        and environment_id=${event.environmentId} and id=${event.eventId}
      limit 1
    `;
    if (!existing[0] || stableJson(immutableEvent(existing[0].record)) !== stableJson(immutableEvent(event))) {
      throw new DetectionEvidenceBindingError(
        "immutable_conflict",
        `Telemetry identity ${event.eventId} already exists with a different scope or immutable payload.`,
      );
    }
    return false;
  }

  await sql`
    insert into telemetry_processing_state (
      tenant_id, organization_id, environment_id, event_id, state,
      attempt_count, processed_at, updated_at
    ) values (
      ${event.tenantId}, ${event.organizationId}, ${event.environmentId}, ${event.eventId},
      'processed', 1, ${event.ingestedAt}, ${event.ingestedAt}
    )
    on conflict (tenant_id, event_id) do nothing
  `;
  return true;
}

async function findDetectionEvidence(
  sql: Sql,
  scope: EntityScope,
  field: "evidence_id" | "alert_event_id",
  value: string,
) {
  const rows = await sql.unsafe<DetectionEvidenceRow[]>(
    `select ${detectionEvidenceColumns} from detection_evidence_v1
     where tenant_id=$1 and organization_id=$2 and environment_id=$3 and ${field}=$4 limit 1`,
    [scope.tenantId, scope.organizationId, scope.environmentId, value],
  );
  return rows[0] ? toDetectionEvidenceRecord(rows[0]) : null;
}

export function getDetectionEvidence(sql: Sql, scope: EntityScope, evidenceId: string) {
  return findDetectionEvidence(sql, scope, "evidence_id", evidenceId);
}

export function getDetectionEvidenceForAlert(sql: Sql, scope: EntityScope, alertEventId: string) {
  return findDetectionEvidence(sql, scope, "alert_event_id", alertEventId);
}

export async function listDetectionEvidenceForAlerts(sql: Sql, scope: EntityScope, alertEventIds: string[]) {
  if (!alertEventIds.length) return [];
  const rows = await sql.unsafe<DetectionEvidenceRow[]>(
    `select ${detectionEvidenceColumns} from detection_evidence_v1
     where tenant_id=$1 and organization_id=$2 and environment_id=$3
       and alert_event_id = any($4::text[])`,
    [scope.tenantId, scope.organizationId, scope.environmentId, alertEventIds],
  );
  return rows.map(toDetectionEvidenceRecord);
}

export async function persistDetectionEvidenceGroup(sql: Sql, group: DetectionEvidenceIngestionGroup) {
  const { record } = group;
  const existing = await getDetectionEvidence(sql, record, record.evidenceId);
  const decision = detectionEvidencePersistenceDecision(existing, record);

  let insertedTransportMember = false;
  for (const event of [group.sourceEvent, group.evidenceEvent, group.alertEvent]) {
    insertedTransportMember = (await persistTransportEvent(sql, event)) || insertedTransportMember;
  }
  if (decision === "duplicate" && existing) {
    if (insertedTransportMember) {
      throw new DetectionEvidenceBindingError(
        "immutable_conflict",
        "Existing evidence has an incomplete immutable transport group.",
      );
    }
    return { status: "duplicate" as const, evidence: existing };
  }

  const rows = await sql<DetectionEvidenceRow[]>`
    insert into detection_evidence_v1 (
      tenant_id, organization_id, environment_id, evidence_id, evidence_event_id, alert_event_id,
      schema_version, content_sha256, integrity_state, source_event_id, agent_session_id, source_sequence_number,
      causality_id, rule_id, rule_version, rule_mode, matched, risk_score, risk_level, category,
      action, outcome, kind, dataset, attack_mappings, matched_factors, risk_factors, entity_ids,
      truth_state, provider_id, provider_state, collection_mode, coverage, coverage_scope, loss_counter,
      restart_counter, quality_observed_at, observation_time, completeness, missing_evidence,
      privacy_boundary, screenshot_evidence_ids, evidence_created_at, ingested_at
    ) values (
      ${record.tenantId}, ${record.organizationId}, ${record.environmentId}, ${record.evidenceId},
      ${record.evidenceEventId}, ${record.alertEventId}, ${record.schemaVersion}, ${record.contentSha256},
      ${record.integrityState},
      ${record.sourceEventId}, ${record.agentSessionId ?? null}, ${record.sourceSequenceNumber ?? null},
      ${record.causalityId ?? null}, ${record.ruleId}, ${record.ruleVersion}, ${record.ruleMode},
      ${record.matched}, ${record.riskScore}, ${record.riskLevel}, ${record.category}, ${record.action},
      ${record.outcome}, ${record.kind}, ${record.dataset}, ${sql.json(record.attackMappings)},
      ${sql.json(record.matchedFactors)}, ${sql.json(record.riskFactors)}, ${sql.json(record.entityIds)},
      ${record.truthState}, ${record.providerQuality.providerId}, ${record.providerQuality.providerState},
      ${record.providerQuality.collectionMode}, ${record.providerQuality.coverage},
      ${record.providerQuality.coverageScope}, ${record.providerQuality.lossCounter},
      ${record.providerQuality.restartCounter}, ${record.providerQuality.qualityObservedAt ?? null},
      ${record.observationTime}, ${record.completeness}, ${sql.json(record.missingEvidence)},
      ${record.privacyBoundary}, ${sql.json(record.screenshotEvidenceIds)}, ${record.createdAt}, ${record.ingestedAt}
    )
    on conflict (tenant_id, organization_id, environment_id, evidence_id) do nothing
    returning ${sql.unsafe(detectionEvidenceColumns)}
  `;
  if (rows[0]) return { status: "created" as const, evidence: toDetectionEvidenceRecord(rows[0]) };

  const raced = await getDetectionEvidence(sql, record, record.evidenceId);
  detectionEvidencePersistenceDecision(raced, record);
  if (!raced)
    throw new DetectionEvidenceBindingError(
      "immutable_conflict",
      "Detection evidence insert conflicted outside the authenticated scope.",
    );
  return { status: "duplicate" as const, evidence: raced };
}
