import "server-only";

import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import type { SocFleetRow, SocFleetSummary } from "@/types/soc";
import type { EntityScope } from "@/types/tenancy";

type FleetDbRow = {
  id: string;
  device_id: string;
  hostname: string;
  os: string;
  version: string;
  status: string;
  health_score: number;
  last_heartbeat_at: string | null;
  policy_id: string;
  policy_version: string;
  policy_state: string;
  integrity_state: string;
  queued_telemetry_events: number;
  heartbeat_record: Record<string, unknown> | null;
  exposure_record: Record<string, unknown> | null;
  open_detections: number;
  critical_detections: number;
  pending_commands: number;
};

function numberValue(value: unknown, fallback = 0) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function exposureCounts(record: Record<string, unknown> | null) {
  const findings = Array.isArray(record?.findings) ? record.findings : [];
  const critical = findings.filter((item) => {
    if (!item || typeof item !== "object") return false;
    const severity = String((item as Record<string, unknown>).severity ?? "").toLowerCase();
    const score = numberValue((item as Record<string, unknown>).exposureScore);
    return severity === "critical" || score >= 85;
  }).length;
  return { total: findings.length, critical };
}

function enterpriseScore(record: Record<string, unknown> | null): number | undefined {
  const enterprise = record?.enterprise;
  if (!enterprise || typeof enterprise !== "object") return undefined;
  const value = (enterprise as Record<string, unknown>).healthScore;
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

export async function getSocFleet(scope: EntityScope): Promise<SocFleetSummary> {
  const sql = getPostgresClient();
  const rows = await withRlsScope(sql, scope, (tx) => tx<FleetDbRow[]>`
    select
      a.id, a.device_id, a.hostname, a.os, a.version, a.status, a.health_score,
      a.last_heartbeat_at, a.policy_id, a.policy_version, a.policy_state,
      a.integrity_state, a.queued_telemetry_events,
      hb.record as heartbeat_record,
      exp.record as exposure_record,
      coalesce(det.open_detections, 0)::int as open_detections,
      coalesce(det.critical_detections, 0)::int as critical_detections,
      coalesce(cmd.pending_commands, 0)::int as pending_commands
    from managed_agents a
    left join lateral (
      select h.record
      from agent_heartbeats h
      where h.tenant_id = a.tenant_id and h.agent_id = a.id
      order by h.received_at desc
      limit 1
    ) hb on true
    left join lateral (
      select e.record
      from agent_exposure_assessments e
      where e.tenant_id = a.tenant_id and e.agent_id = a.id
      order by e.assessed_at desc
      limit 1
    ) exp on true
    left join lateral (
      select
        count(*) filter (where coalesce(s.status, 'new') not in ('resolved','suppressed')) as open_detections,
        count(*) filter (
          where t.record ->> 'severity' = 'critical'
            and coalesce(s.status, 'new') not in ('resolved','suppressed')
        ) as critical_detections
      from telemetry_events t
      left join operational_alert_states s
        on s.tenant_id = t.tenant_id
        and s.organization_id = t.organization_id
        and s.environment_id = t.environment_id
        and s.fingerprint = coalesce(t.record -> 'metadata' ->> 'alertFingerprint', '')
      where t.tenant_id = a.tenant_id
        and t.organization_id = a.organization_id
        and t.environment_id = a.environment_id
        and t.record ->> 'deviceId' = a.device_id
        and t.event_type in ('alert_raised','policy_violation','agent_tampering','queue_integrity_warning')
        and t.occurred_at >= now() - interval '30 days'
    ) det on true
    left join lateral (
      select count(*) as pending_commands
      from agent_commands c
      where c.tenant_id = a.tenant_id and c.agent_id = a.id
        and c.state in ('draft','approval_pending','approved','queued','delivered','acknowledged','running','verifying')
    ) cmd on true
    where a.tenant_id = ${scope.tenantId}
      and a.organization_id = ${scope.organizationId}
      and a.environment_id = ${scope.environmentId}
    order by
      case a.status when 'attention' then 0 when 'offline' then 1 when 'outdated' then 2 else 3 end,
      a.health_score asc,
      a.hostname asc
    limit 1000
  `);

  const fleetRows: SocFleetRow[] = rows.map((row) => {
    const exposure = exposureCounts(row.exposure_record);
    return {
      agentId: row.id,
      deviceId: row.device_id,
      hostname: row.hostname,
      os: row.os,
      version: row.version,
      status: row.status,
      healthScore: row.health_score,
      lastHeartbeatAt: row.last_heartbeat_at ?? undefined,
      policyId: row.policy_id,
      policyVersion: row.policy_version,
      policyState: row.policy_state,
      integrityState: row.integrity_state,
      queueDepth: row.queued_telemetry_events,
      enterpriseScore: enterpriseScore(row.heartbeat_record),
      openDetections: row.open_detections,
      criticalDetections: row.critical_detections,
      exposureFindings: exposure.total,
      criticalExposure: exposure.critical,
      pendingCommands: row.pending_commands,
    };
  });

  return {
    generatedAt: new Date().toISOString(),
    total: fleetRows.length,
    online: fleetRows.filter((row) => row.status === "healthy").length,
    degraded: fleetRows.filter((row) => ["attention", "outdated"].includes(row.status)).length,
    offline: fleetRows.filter((row) => row.status === "offline").length,
    criticalDetections: fleetRows.reduce((sum, row) => sum + row.criticalDetections, 0),
    criticalExposure: fleetRows.reduce((sum, row) => sum + row.criticalExposure, 0),
    policyPending: fleetRows.filter((row) => row.policyState !== "acknowledged").length,
    rows: fleetRows,
  };
}
