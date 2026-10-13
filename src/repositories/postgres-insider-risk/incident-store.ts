import type { Sql } from "postgres";

import { RepositoryError } from "@/repositories/repository-error";
import { readRecord, type RecordRow } from "@/repositories/postgres-insider-risk/record";
import type { EvidenceRecord, InsiderIncident, ResponseAction } from "@/types/insider-risk";
import type { EntityScope } from "@/types/tenancy";

import { incidentFromRow, type IncidentRow } from "@/persistence/incidents/incident-row";

export async function createIncident(sql: Sql, incident: InsiderIncident) {
  await sql`
    insert into insider_incidents (
      id, tenant_id, organization_id, environment_id, status, severity,
      related_user_id, related_device_id, truth_state, updated_at, record
    ) values (
      ${incident.id}, ${incident.tenantId}, ${incident.organizationId},
      ${incident.environmentId}, ${incident.status}, ${incident.severity},
      ${incident.relatedUserId ?? null}, ${incident.relatedDeviceId ?? null},
      ${incident.truthState}, ${incident.updatedAt}, ${sql.json(incident)}
    )
    on conflict (tenant_id, id) do nothing
  `;
  return incident;
}

export async function listIncidents(sql: Sql, scope: EntityScope) {
  const rows = await sql<IncidentRow[]>`
    select id,tenant_id,organization_id,environment_id,status,severity,related_user_id,related_device_id,truth_state,updated_at,record
    from insider_incidents
    where tenant_id = ${scope.tenantId}
      and organization_id = ${scope.organizationId}
      and environment_id = ${scope.environmentId}
    order by updated_at desc
  `;
  return rows.map(incidentFromRow);
}

export async function getIncident(sql: Sql, scope: EntityScope, incidentId: string) {
  const rows = await sql<IncidentRow[]>`
    select id,tenant_id,organization_id,environment_id,status,severity,related_user_id,related_device_id,truth_state,updated_at,record
    from insider_incidents
    where tenant_id = ${scope.tenantId}
      and organization_id = ${scope.organizationId}
      and environment_id = ${scope.environmentId}
      and id = ${incidentId}
    limit 1
  `;
  return rows[0] ? incidentFromRow(rows[0]) : null;
}

export async function createEvidence(sql: Sql, evidence: EvidenceRecord) {
  await sql`
    insert into incident_evidence (
      id, tenant_id, organization_id, environment_id, incident_id,
      event_id, observed_at, truth_state, record
    ) values (
      ${evidence.id}, ${evidence.tenantId}, ${evidence.organizationId},
      ${evidence.environmentId}, ${evidence.incidentId}, ${evidence.eventId},
      ${evidence.observedAt}, ${evidence.truthState}, ${sql.json(evidence)}
    )
    on conflict (tenant_id, id) do nothing
  `;
  return evidence;
}

export async function listEvidence(sql: Sql, scope: EntityScope, incidentId: string) {
  const rows = await sql<RecordRow[]>`
    select record from incident_evidence
    where tenant_id = ${scope.tenantId}
      and organization_id = ${scope.organizationId}
      and environment_id = ${scope.environmentId}
      and incident_id = ${incidentId}
    order by observed_at asc
  `;
  return rows.map((row) => row.record as EvidenceRecord);
}

export async function createResponseAction(sql: Sql, action: ResponseAction) {
  await sql`
    insert into response_actions (
      id, tenant_id, organization_id, environment_id, incident_id,
      state, version, updated_at, record
    ) values (
      ${action.id}, ${action.tenantId}, ${action.organizationId},
      ${action.environmentId}, ${action.incidentId}, ${action.state},
      ${action.version}, ${action.updatedAt}, ${sql.json(action)}
    )
    on conflict (tenant_id, id) do nothing
  `;
  return action;
}

export async function getResponseAction(sql: Sql, scope: EntityScope, actionId: string) {
  const rows = await sql<RecordRow[]>`
    select record from response_actions
    where tenant_id = ${scope.tenantId}
      and organization_id = ${scope.organizationId}
      and environment_id = ${scope.environmentId}
      and id = ${actionId}
    limit 1
  `;
  return readRecord<ResponseAction>(rows[0]);
}

export async function listResponseActions(sql: Sql, scope: EntityScope, incidentId: string) {
  const rows = await sql<RecordRow[]>`
    select record from response_actions
    where tenant_id = ${scope.tenantId}
      and organization_id = ${scope.organizationId}
      and environment_id = ${scope.environmentId}
      and incident_id = ${incidentId}
    order by updated_at desc
  `;
  return rows.map((row) => row.record as ResponseAction);
}

export async function updateResponseAction(
  sql: Sql,
  scope: EntityScope,
  actionId: string,
  expectedVersion: number,
  update: (current: ResponseAction) => ResponseAction,
) {
  return sql.begin(async (transaction) => {
    const rows = await transaction<RecordRow[]>`
      select record from response_actions
      where tenant_id = ${scope.tenantId}
        and organization_id = ${scope.organizationId}
        and environment_id = ${scope.environmentId}
        and id = ${actionId}
      for update
    `;
    const existing = readRecord<ResponseAction>(rows[0]);
    if (!existing) {
      throw new RepositoryError("REQUEST_ALREADY_EXISTS", "Response action not found.");
    }
    if (existing.version !== expectedVersion) {
      throw new RepositoryError("VERSION_CONFLICT", "The response action changed while it was being reviewed.", {
        currentVersion: existing.version,
      });
    }

    const next = update(existing);
    const updated = await transaction<RecordRow[]>`
      update response_actions
      set state = ${next.state},
          version = ${next.version},
          updated_at = ${next.updatedAt},
          record = ${transaction.json(next)}
      where tenant_id = ${scope.tenantId}
        and organization_id = ${scope.organizationId}
        and environment_id = ${scope.environmentId}
        and id = ${actionId}
        and version = ${expectedVersion}
      returning record
    `;
    if (!updated[0]) {
      throw new RepositoryError("VERSION_CONFLICT", "The response action changed while it was being reviewed.");
    }
    return updated[0].record as ResponseAction;
  });
}
