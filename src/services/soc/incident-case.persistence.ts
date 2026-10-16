import "server-only";

import type { Sql } from "postgres";

import { toJsonValue } from "@/lib/json-value";
import { nextId } from "@/services/soc/incident-case.store";
import type { IncidentCase, IncidentCaseActivity, IncidentCaseDecision, IncidentCaseSla } from "@/types/incident-case";
import type { InsiderIncident } from "@/types/insider-risk";
import type { EntityScope } from "@/types/tenancy";
import type { SessionUser } from "@/types/user";

export function calculateCaseSla(record: IncidentCase): IncidentCaseSla {
  const start = new Date(record.openedAt).getTime();
  const stop = record.closedAt ? new Date(record.closedAt).getTime() : Date.now();
  const due = new Date(record.slaDueAt).getTime();
  const elapsedMinutes = Math.max(0, Math.round((stop - start) / 60_000));
  const remainingMinutes = Math.round((due - stop) / 60_000);
  const percentageConsumed = Math.max(0, Math.round((elapsedMinutes / Math.max(1, record.slaTargetMinutes)) * 100));
  const state =
    record.state !== "open"
      ? "stopped"
      : remainingMinutes < 0
        ? "breached"
        : percentageConsumed >= 80
          ? "at_risk"
          : "within";
  return {
    targetMinutes: record.slaTargetMinutes,
    dueAt: record.slaDueAt,
    state,
    elapsedMinutes,
    remainingMinutes,
    percentageConsumed,
  };
}

export async function persistCaseTx(sql: Sql, record: IncidentCase) {
  await sql`
    update incident_cases
    set title=${record.title},
        phase=${record.phase},
        state=${record.state},
        severity=${record.severity},
        owner_id=${record.ownerId ?? null},
        containment_state=${record.containmentState},
        sla_target_minutes=${record.slaTargetMinutes},
        sla_due_at=${record.slaDueAt},
        sla_source=${record.slaSource},
        closure_reason=${record.closureReason ?? null},
        classification=${record.classification ?? null},
        root_cause_category=${record.rootCauseCategory ?? null},
        root_cause_summary=${record.rootCauseSummary ?? null},
        merged_into_case_id=${record.mergedIntoCaseId ?? null},
        version=${record.version},
        opened_at=${record.openedAt},
        investigation_started_at=${record.investigationStartedAt ?? null},
        decision_recorded_at=${record.decisionRecordedAt ?? null},
        response_started_at=${record.responseStartedAt ?? null},
        recovery_started_at=${record.recoveryStartedAt ?? null},
        closed_at=${record.closedAt ?? null},
        updated_at=${record.updatedAt},
        record=${sql.json(record)}
    where tenant_id=${record.tenantId}
      and organization_id=${record.organizationId}
      and environment_id=${record.environmentId}
      and id=${record.id}
  `;
}

export async function activityTx(
  sql: Sql,
  record: IncidentCase,
  actor: SessionUser,
  eventType: string,
  what: string,
  why: string,
  evidenceIds: string[] = [],
  metadata: Record<string, unknown> = {},
) {
  const activity: IncidentCaseActivity = {
    id: nextId("act"),
    eventType,
    actorId: actor.id,
    actorLabel: actor.name,
    what,
    why,
    evidenceIds: [...new Set(evidenceIds)],
    metadata,
    occurredAt: new Date().toISOString(),
  };
  await sql`
    insert into incident_case_activity (
      id, tenant_id, organization_id, environment_id, case_id, event_type,
      actor_id, actor_label, what, why, evidence_ids, metadata, occurred_at
    ) values (
      ${activity.id}, ${record.tenantId}, ${record.organizationId}, ${record.environmentId},
      ${record.id}, ${eventType}, ${actor.id}, ${actor.name}, ${what}, ${why},
      ${sql.json(activity.evidenceIds)}, ${sql.json(toJsonValue(metadata))}, ${activity.occurredAt}
    )
  `;
  return activity;
}

export async function decisionTx(
  sql: Sql,
  record: IncidentCase,
  actor: SessionUser,
  input: {
    decisionType: IncidentCaseDecision["decisionType"];
    what: string;
    why: string;
    evidenceIds: string[];
    responseActionIds?: string[];
  },
) {
  const decision: IncidentCaseDecision = {
    id: nextId("dec"),
    decisionType: input.decisionType,
    what: input.what,
    why: input.why,
    actorId: actor.id,
    actorLabel: actor.name,
    evidenceIds: [...new Set(input.evidenceIds)],
    responseActionIds: [...new Set(input.responseActionIds ?? [])],
    occurredAt: new Date().toISOString(),
  };
  await sql`
    insert into incident_case_decisions (
      id, tenant_id, organization_id, environment_id, case_id, decision_type,
      what, why, actor_id, actor_label, evidence_ids, response_action_ids,
      occurred_at, record
    ) values (
      ${decision.id}, ${record.tenantId}, ${record.organizationId}, ${record.environmentId},
      ${record.id}, ${decision.decisionType}, ${decision.what}, ${decision.why},
      ${actor.id}, ${actor.name}, ${sql.json(decision.evidenceIds)},
      ${sql.json(decision.responseActionIds)}, ${decision.occurredAt}, ${sql.json(decision)}
    )
  `;
  return decision;
}

function compatibleIncidentStatus(record: IncidentCase): InsiderIncident["status"] {
  if (record.state !== "open" || record.phase === "closure") return "resolved";
  if (["verified", "contained"].includes(record.containmentState)) return "contained";
  if (record.phase === "recovery") return "monitoring";
  if (["investigation", "decision", "response"].includes(record.phase)) return "investigating";
  return "new";
}

function applyDisposition(record: IncidentCase, incident: InsiderIncident) {
  if (record.classification === "false_positive") incident.disposition = "false_positive";
  else if (record.classification === "expected_activity") {
    incident.disposition = "expected_administrative_activity";
  } else if (record.classification === "benign_true_positive") {
    incident.disposition = "benign_anomaly";
  } else if (record.classification === "confirmed_policy_violation") {
    incident.disposition = "confirmed_policy_violation";
  } else if (record.classification === "confirmed_malicious") incident.disposition = "escalated";
  else if (record.classification === "inconclusive") incident.disposition = "insufficient_evidence";
}

export async function syncIncidentMembersTx(sql: Sql, scope: EntityScope, record: IncidentCase) {
  const rows = await sql<{ id: string; record: InsiderIncident }[]>`
    select i.id, i.record
    from insider_incidents i
    join incident_case_incidents m
      on m.tenant_id=i.tenant_id
     and m.organization_id=i.organization_id
     and m.environment_id=i.environment_id
     and m.incident_id=i.id
    where m.tenant_id=${scope.tenantId}
      and m.organization_id=${scope.organizationId}
      and m.environment_id=${scope.environmentId}
      and m.case_id=${record.id}
  `;
  for (const row of rows) {
    const next: InsiderIncident = {
      ...row.record,
      status: compatibleIncidentStatus(record),
      severity: record.severity,
      ownerId: record.ownerId,
      updatedAt: record.updatedAt,
      version: row.record.version + 1,
    };
    applyDisposition(record, next);
    await sql`
      update insider_incidents
      set status=${next.status},
          severity=${next.severity},
          updated_at=${next.updatedAt},
          record=${sql.json(next)}
      where tenant_id=${scope.tenantId}
        and organization_id=${scope.organizationId}
        and environment_id=${scope.environmentId}
        and id=${row.id}
    `;
  }
}
