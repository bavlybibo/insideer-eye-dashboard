import "server-only";

import { randomUUID } from "node:crypto";
import type { Sql } from "postgres";

import { INCIDENT_CASE_SLA_TARGET_MINUTES } from "@/config/incident-case-lifecycle";
import { RepositoryError } from "@/repositories/repository-error";
import type {
  IncidentCase,
} from "@/types/incident-case";
import type { IncidentSeverity } from "@/types/incident";
import type { EntityScope } from "@/types/tenancy";

export function caseIdForIncident(incidentId: string) {
  return `case_${incidentId}`;
}

export function defaultSlaMinutes(severity: IncidentSeverity) {
  return INCIDENT_CASE_SLA_TARGET_MINUTES[severity];
}

export function nextId(prefix: string) {
  return `${prefix}_${randomUUID().replaceAll("-", "")}`;
}

function iso(value: unknown) {
  return new Date(String(value)).toISOString();
}

export function rowToCase(row: Record<string, unknown>): IncidentCase {
  return {
    tenantId: String(row.tenant_id),
    organizationId: String(row.organization_id),
    environmentId: String(row.environment_id),
    id: String(row.id),
    title: String(row.title),
    phase: String(row.phase) as IncidentCase["phase"],
    state: String(row.state) as IncidentCase["state"],
    severity: String(row.severity) as IncidentCase["severity"],
    ownerId: row.owner_id ? String(row.owner_id) : undefined,
    containmentState: String(row.containment_state) as IncidentCase["containmentState"],
    slaTargetMinutes: Number(row.sla_target_minutes),
    slaDueAt: iso(row.sla_due_at),
    slaSource: String(row.sla_source),
    closureReason: row.closure_reason
      ? String(row.closure_reason) as IncidentCase["closureReason"]
      : undefined,
    classification: row.classification
      ? String(row.classification) as IncidentCase["classification"]
      : undefined,
    rootCauseCategory: row.root_cause_category
      ? String(row.root_cause_category) as IncidentCase["rootCauseCategory"]
      : undefined,
    rootCauseSummary: row.root_cause_summary ? String(row.root_cause_summary) : undefined,
    mergedIntoCaseId: row.merged_into_case_id ? String(row.merged_into_case_id) : undefined,
    version: Number(row.version),
    openedAt: iso(row.opened_at),
    investigationStartedAt: row.investigation_started_at
      ? iso(row.investigation_started_at)
      : undefined,
    decisionRecordedAt: row.decision_recorded_at ? iso(row.decision_recorded_at) : undefined,
    responseStartedAt: row.response_started_at ? iso(row.response_started_at) : undefined,
    recoveryStartedAt: row.recovery_started_at ? iso(row.recovery_started_at) : undefined,
    closedAt: row.closed_at ? iso(row.closed_at) : undefined,
    updatedAt: iso(row.updated_at),
  };
}

type NewIncidentCaseInput = {
  id: string;
  tenantId: string;
  organizationId: string;
  environmentId: string;
  title: string;
  severity: IncidentSeverity;
  ownerId?: string;
  createdAt: string;
  updatedAt: string;
  status: string;
  evidenceIds?: string[];
};

export async function createCaseForIncidentTx(sql: Sql, incident: NewIncidentCaseInput) {
  const id = caseIdForIncident(incident.id);
  const target = defaultSlaMinutes(incident.severity);
  const phase = incident.status === "investigating"
    ? "investigation"
    : incident.status === "contained"
      ? "response"
      : incident.status === "monitoring"
        ? "recovery"
        : incident.status === "resolved"
          ? "closure"
          : "incident";
  const state = incident.status === "resolved" ? "closed" : "open";
  const containmentState = incident.status === "contained"
    ? "contained"
    : incident.status === "monitoring" || incident.status === "resolved"
      ? "verified"
      : "none";
  const dueAt = new Date(new Date(incident.createdAt).getTime() + target * 60_000).toISOString();
  const advancedAt = incident.updatedAt;

  const created = await sql<{ id: string }[]>`
    insert into incident_cases (
      id, tenant_id, organization_id, environment_id, title, phase, state, severity,
      owner_id, containment_state, sla_target_minutes, sla_due_at, sla_source, version,
      opened_at, investigation_started_at, response_started_at, recovery_started_at,
      closed_at, updated_at, record
    ) values (
      ${id}, ${incident.tenantId}, ${incident.organizationId}, ${incident.environmentId},
      ${incident.title}, ${phase}, ${state}, ${incident.severity}, ${incident.ownerId ?? null},
      ${containmentState}, ${target}, ${dueAt}, 'product_default', 1, ${incident.createdAt},
      ${["investigating", "contained", "monitoring", "resolved"].includes(incident.status) ? advancedAt : null},
      ${["contained", "monitoring", "resolved"].includes(incident.status) ? advancedAt : null},
      ${["monitoring", "resolved"].includes(incident.status) ? advancedAt : null},
      ${incident.status === "resolved" ? advancedAt : null}, ${incident.updatedAt},
      ${sql.json({ source: "incident-orchestrator", incidentId: incident.id })}
    )
    on conflict (id) do nothing
    returning id
  `;

  await sql`
    insert into incident_case_incidents (
      tenant_id, organization_id, environment_id, case_id, incident_id,
      relation, added_by, added_at
    ) values (
      ${incident.tenantId}, ${incident.organizationId}, ${incident.environmentId}, ${id},
      ${incident.id}, 'primary', 'system:incident-orchestrator', ${incident.createdAt}
    )
    on conflict (tenant_id, incident_id) do nothing
  `;

  if (!created.length) return id;

  if (incident.ownerId) {
    await sql`
      insert into incident_case_collaborators (
        tenant_id, organization_id, environment_id, case_id, user_id, role, added_by, added_at
      )
      select
        ${incident.tenantId}, ${incident.organizationId}, ${incident.environmentId}, ${id},
        u.id, 'lead', 'system:incident-orchestrator', ${incident.createdAt}
      from iam_users u
      where u.id=${incident.ownerId}
        and u.tenant_id=${incident.tenantId}
        and u.organization_id=${incident.organizationId}
        and u.environment_id=${incident.environmentId}
      on conflict (tenant_id, case_id, user_id) do nothing
    `;
  }

  await sql`
    insert into incident_case_activity (
      id, tenant_id, organization_id, environment_id, case_id, event_type,
      actor_id, actor_label, what, why, evidence_ids, metadata, occurred_at
    ) values (
      ${nextId("act")}, ${incident.tenantId}, ${incident.organizationId},
      ${incident.environmentId}, ${id}, 'case.opened', 'system:incident-orchestrator',
      'Incident orchestrator', 'Case opened from a provider-backed incident.',
      'Preserve investigation ownership and decision history from detection through closure.',
      ${sql.json(incident.evidenceIds ?? [])}, ${sql.json({ incidentId: incident.id })},
      ${incident.createdAt}
    )
  `;
  return id;
}

export async function loadCaseByIncidentTx(
  sql: Sql,
  scope: EntityScope,
  incidentId: string,
  lock = false,
) {
  const rows = lock
    ? await sql<Record<string, unknown>[]>`
        select c.*
        from incident_cases c
        join incident_case_incidents m
          on m.case_id=c.id
         and m.tenant_id=c.tenant_id
         and m.organization_id=c.organization_id
         and m.environment_id=c.environment_id
        where c.tenant_id=${scope.tenantId}
          and c.organization_id=${scope.organizationId}
          and c.environment_id=${scope.environmentId}
          and m.incident_id=${incidentId}
        limit 1
        for update of c
      `
    : await sql<Record<string, unknown>[]>`
        select c.*
        from incident_cases c
        join incident_case_incidents m
          on m.case_id=c.id
         and m.tenant_id=c.tenant_id
         and m.organization_id=c.organization_id
         and m.environment_id=c.environment_id
        where c.tenant_id=${scope.tenantId}
          and c.organization_id=${scope.organizationId}
          and c.environment_id=${scope.environmentId}
          and m.incident_id=${incidentId}
        limit 1
      `;
  return rows[0] ? rowToCase(rows[0]) : null;
}


export async function acquireCasePairLockTx(
  sql: Sql,
  scope: EntityScope,
  incidentIds: [string, string],
) {
  const uniqueIncidentIds = [...new Set(incidentIds)];
  if (uniqueIncidentIds.length !== 2) return;
  const rows = await sql<{ case_id: string }[]>`
    select case_id
    from incident_case_incidents
    where tenant_id=${scope.tenantId}
      and organization_id=${scope.organizationId}
      and environment_id=${scope.environmentId}
      and incident_id = any(${uniqueIncidentIds}::text[])
    order by case_id
  `;
  if (rows.length !== 2) return;
  const pairKey = [scope.tenantId, scope.organizationId, scope.environmentId, ...rows.map((row) => row.case_id)]
    .join("|");
  await sql`select pg_advisory_xact_lock(hashtextextended(${pairKey}, 0))`;
}

export async function assertEvidenceBelongsToCaseTx(
  sql: Sql,
  scope: EntityScope,
  caseId: string,
  evidenceIds: string[],
) {
  const unique = [...new Set(evidenceIds)];
  if (!unique.length) return;
  const rows = await sql<{ id: string }[]>`
    select e.id
    from incident_evidence e
    join incident_case_incidents m
      on m.tenant_id=e.tenant_id
     and m.organization_id=e.organization_id
     and m.environment_id=e.environment_id
     and m.incident_id=e.incident_id
    where e.tenant_id=${scope.tenantId}
      and e.organization_id=${scope.organizationId}
      and e.environment_id=${scope.environmentId}
      and m.case_id=${caseId}
      and e.id = any(${unique}::text[])
  `;
  if (rows.length !== unique.length) {
    throw new RepositoryError(
      "VALIDATION_ERROR",
      "Every evidence reference must belong to an incident member of the current case.",
    );
  }
}

export async function assertResponseActionsBelongToCaseTx(
  sql: Sql,
  scope: EntityScope,
  caseId: string,
  actionIds: string[],
) {
  const unique = [...new Set(actionIds)];
  if (!unique.length) return;
  const rows = await sql<{ id: string }[]>`
    select a.id
    from response_actions a
    join incident_case_incidents m
      on m.tenant_id=a.tenant_id
     and m.organization_id=a.organization_id
     and m.environment_id=a.environment_id
     and m.incident_id=a.incident_id
    where a.tenant_id=${scope.tenantId}
      and a.organization_id=${scope.organizationId}
      and a.environment_id=${scope.environmentId}
      and m.case_id=${caseId}
      and a.id = any(${unique}::text[])
  `;
  if (rows.length !== unique.length) {
    throw new RepositoryError(
      "VALIDATION_ERROR",
      "Every response-action reference must belong to an incident member of the current case.",
    );
  }
}
