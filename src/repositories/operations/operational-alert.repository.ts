import "server-only";

import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import type { OperationalAlertStatus } from "@/types/operational-alert";
import type { EntityScope } from "@/types/tenancy";

export type AlertStateRecord = {
  fingerprint: string; status: OperationalAlertStatus; owner_id: string | null; note: string | null;
  suppressed_until: string | null; incident_id: string | null;
};

export async function loadOperationalAlertStates(scope: EntityScope) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, (tx) => tx<AlertStateRecord[]>`
    select fingerprint, status, owner_id, note, suppressed_until, incident_id from operational_alert_states
  `);
}

export async function upsertOperationalAlertState(input: {
  scope: EntityScope; fingerprint: string; status: OperationalAlertStatus; ownerId?: string; note?: string;
  suppressedUntil?: string; incidentId?: string; observedAt: string;
}) {
  const sql = getPostgresClient();
  const rows = await withRlsScope(sql, input.scope, (tx) => tx<AlertStateRecord[]>`
    insert into operational_alert_states (
      tenant_id, organization_id, environment_id, fingerprint, status, owner_id, note, suppressed_until, incident_id, version, created_at, updated_at
    ) values (
      ${input.scope.tenantId}, ${input.scope.organizationId}, ${input.scope.environmentId}, ${input.fingerprint}, ${input.status},
      ${input.ownerId ?? null}, ${input.note ?? null}, ${input.suppressedUntil ?? null}, ${input.incidentId ?? null}, 1, ${input.observedAt}, ${input.observedAt}
    )
    on conflict (tenant_id, organization_id, environment_id, fingerprint) do update set
      status=excluded.status, owner_id=coalesce(excluded.owner_id, operational_alert_states.owner_id),
      note=coalesce(excluded.note, operational_alert_states.note), suppressed_until=excluded.suppressed_until,
      incident_id=coalesce(excluded.incident_id, operational_alert_states.incident_id),
      version=operational_alert_states.version+1, updated_at=excluded.updated_at
    returning fingerprint, status, owner_id, note, suppressed_until, incident_id
  `);
  return rows[0];
}
