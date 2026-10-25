import type { Sql } from "postgres";

import type { ExplainableRiskAssessment, InsiderIncident } from "@/types/insider-risk";
import type { EntityScope } from "@/types/tenancy";

export async function resetSimulatedData(
  sql: Sql,
  scope: EntityScope,
  scenarioId?: string,
) {
  await sql.begin(async (transaction) => {
    const events = await transaction<{ id: string; record: unknown }[]>`
      select id, record from telemetry_events
      where tenant_id = ${scope.tenantId}
        and organization_id = ${scope.organizationId}
        and environment_id = ${scope.environmentId}
        and truth_state = 'simulated'
        and (${scenarioId ?? null}::text is null or simulated_scenario_id = ${scenarioId ?? null})
    `;
    const eventIds = new Set(events.map((item) => item.id));
    if (!eventIds.size) return;

    const incidentRows = await transaction<{ id: string; record: unknown }[]>`
      select id, record from insider_incidents
      where tenant_id = ${scope.tenantId}
        and organization_id = ${scope.organizationId}
        and environment_id = ${scope.environmentId}
    `;
    const incidentIds = incidentRows
      .filter((row) => {
        const incident = row.record as Partial<InsiderIncident>;
        return incident.eventIds?.some((eventId) => eventIds.has(eventId)) ?? false;
      })
      .map((row) => row.id);

    for (const incidentId of incidentIds) {
      await transaction`
        delete from response_actions
        where tenant_id = ${scope.tenantId} and incident_id = ${incidentId}
      `;
      await transaction`
        delete from incident_evidence
        where tenant_id = ${scope.tenantId} and incident_id = ${incidentId}
      `;
      await transaction`
        delete from insider_incidents
        where tenant_id = ${scope.tenantId} and id = ${incidentId}
      `;
    }

    for (const eventId of eventIds) {
      await transaction`
        delete from detections
        where tenant_id = ${scope.tenantId} and record ->> 'eventId' = ${eventId}
      `;
      await transaction`
        delete from incident_evidence
        where tenant_id = ${scope.tenantId} and event_id = ${eventId}
      `;
      await transaction`
        delete from telemetry_events
        where tenant_id = ${scope.tenantId} and id = ${eventId}
      `;
    }

    const assessments = await transaction<{ id: string; record: unknown }[]>`
      select id, record from risk_assessments
      where tenant_id = ${scope.tenantId}
        and organization_id = ${scope.organizationId}
        and environment_id = ${scope.environmentId}
    `;
    for (const row of assessments) {
      const assessment = row.record as Partial<ExplainableRiskAssessment>;
      if (assessment.eventIds?.some((eventId) => eventIds.has(eventId))) {
        await transaction`
          delete from risk_assessments
          where tenant_id = ${scope.tenantId} and id = ${row.id}
        `;
      }
    }
  });
}
