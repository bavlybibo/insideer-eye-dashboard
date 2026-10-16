import "server-only";

import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import type { InsiderIncident } from "@/types/insider-risk";
import type { EntityScope } from "@/types/tenancy";

type IncidentContextRow = {
  id: string; status: InsiderIncident["status"]; severity: InsiderIncident["severity"];
  related_user_id: string | null; related_device_id: string | null; truth_state: InsiderIncident["truthState"];
  updated_at: string | Date; record: InsiderIncident;
};

function normalizedIncident(row: IncidentContextRow): InsiderIncident {
  return {
    ...row.record,
    id: row.id,
    status: row.status,
    severity: row.severity,
    relatedUserId: row.related_user_id ?? undefined,
    relatedDeviceId: row.related_device_id ?? undefined,
    truthState: row.truth_state,
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : new Date(row.updated_at).toISOString(),
  };
}

export async function loadSocIncidentContext(scope: EntityScope, incidentId: string) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const incidentRows = await tx<IncidentContextRow[]>`
      select id,status,severity,related_user_id,related_device_id,truth_state,updated_at,record
      from insider_incidents where id=${incidentId} limit 1
    `;
    const incident = incidentRows[0] ? normalizedIncident(incidentRows[0]) : undefined;
    const eventIds = incident?.eventIds ?? [];
    if (!eventIds.length) return { incident, eventIds, causalityId: undefined as string | undefined };
    const rows = await tx<{ causality_id: string | null }[]>`
      select record -> 'causality' ->> 'id' as causality_id
      from telemetry_events
      where id = any(${eventIds}::text[]) and record -> 'causality' ->> 'id' is not null
      order by occurred_at desc limit 1
    `;
    return { incident, eventIds, causalityId: rows[0]?.causality_id ?? undefined };
  });
}
