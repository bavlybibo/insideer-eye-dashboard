import "server-only";

import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import type { EntityScope } from "@/types/tenancy";

export type SocRealtimeCursor = {
  heartbeatAt?: string;
  telemetryAt?: string;
  commandAt?: string;
  auditAt?: string;
  incidentAt?: string;
};

export async function getSocRealtimeCursor(scope: EntityScope): Promise<SocRealtimeCursor> {
  const sql = getPostgresClient();
  const rows = await withRlsScope(sql, scope, (tx) => tx<{
    heartbeat_at: string | null;
    telemetry_at: string | null;
    command_at: string | null;
    audit_at: string | null;
    incident_at: string | null;
  }[]>`
    select
      (
        select max(received_at) from agent_heartbeats
        where tenant_id=${scope.tenantId}
          and organization_id=${scope.organizationId}
          and environment_id=${scope.environmentId}
      ) as heartbeat_at,
      (
        select max(occurred_at) from telemetry_events
        where tenant_id=${scope.tenantId}
          and organization_id=${scope.organizationId}
          and environment_id=${scope.environmentId}
      ) as telemetry_at,
      (
        select max(updated_at) from agent_commands
        where tenant_id=${scope.tenantId}
          and organization_id=${scope.organizationId}
          and environment_id=${scope.environmentId}
      ) as command_at,
      (
        select max(occurred_at) from security_audit_events
        where tenant_id=${scope.tenantId}
          and organization_id=${scope.organizationId}
          and environment_id=${scope.environmentId}
      ) as audit_at,
      (
        select max(updated_at) from insider_incidents
        where tenant_id=${scope.tenantId}
          and organization_id=${scope.organizationId}
          and environment_id=${scope.environmentId}
      ) as incident_at
  `);
  const row = rows[0];
  return {
    heartbeatAt: row?.heartbeat_at ?? undefined,
    telemetryAt: row?.telemetry_at ?? undefined,
    commandAt: row?.command_at ?? undefined,
    auditAt: row?.audit_at ?? undefined,
    incidentAt: row?.incident_at ?? undefined,
  };
}

export function cursorChanged(left: SocRealtimeCursor, right: SocRealtimeCursor) {
  return JSON.stringify(left) !== JSON.stringify(right);
}
