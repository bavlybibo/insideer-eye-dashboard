import "server-only";

import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import type { SocSloSnapshot } from "@/types/soc";
import type { EntityScope } from "@/types/tenancy";

function percent(numerator: number, denominator: number) {
  return denominator > 0 ? Math.round((numerator / denominator) * 1000) / 10 : 100;
}

function objectiveState(value: number, target: number, lowerIsBetter = false) {
  if (lowerIsBetter) {
    if (value <= target) return "healthy" as const;
    if (value <= target * 1.5) return "degraded" as const;
    return "breached" as const;
  }
  if (value >= target) return "healthy" as const;
  if (value >= target - 5) return "degraded" as const;
  return "breached" as const;
}

export async function getSocSloSnapshot(scope: EntityScope, windowMinutes = 60): Promise<SocSloSnapshot> {
  const sql = getPostgresClient();
  const window = Math.max(15, Math.min(windowMinutes, 1440));
  const [fleetRows, commandRows, huntRows] = await withRlsScope(sql, scope, (tx) => Promise.all([
    tx<{
      fleet_total: number;
      heartbeat_fresh: number;
      telemetry_fresh: number;
      queue_healthy: number;
    }[]>`
      select
        count(*)::int as fleet_total,
        count(*) filter (where last_heartbeat_at >= now() - interval '3 minutes')::int as heartbeat_fresh,
        count(*) filter (where last_event_at >= now() - interval '10 minutes')::int as telemetry_fresh,
        count(*) filter (where queued_telemetry_events <= 250)::int as queue_healthy
      from managed_agents
      where tenant_id=${scope.tenantId}
        and organization_id=${scope.organizationId}
        and environment_id=${scope.environmentId}
    `,
    tx<{
      total: number;
      success: number;
      p95_ms: number | null;
    }[]>`
      select
        count(*)::int as total,
        count(*) filter (where state='completed')::int as success,
        percentile_cont(0.95) within group (
          order by extract(epoch from (completed_at - created_at)) * 1000
        ) filter (where completed_at is not null)::float8 as p95_ms
      from agent_commands
      where tenant_id=${scope.tenantId}
        and organization_id=${scope.organizationId}
        and environment_id=${scope.environmentId}
        and created_at >= now() - make_interval(mins => ${window})
        and state in ('completed','failed','cancelled')
    `,
    tx<{ p95_ms: number | null }[]>`
      select percentile_cont(0.95) within group (order by duration_ms)::float8 as p95_ms
      from hunting_query_runs
      where tenant_id=${scope.tenantId}
        and organization_id=${scope.organizationId}
        and environment_id=${scope.environmentId}
        and observed_at >= now() - make_interval(mins => ${window})
    `,
  ]));
  const fleet = fleetRows[0] ?? { fleet_total: 0, heartbeat_fresh: 0, telemetry_fresh: 0, queue_healthy: 0 };
  const commands = commandRows[0] ?? { total: 0, success: 0, p95_ms: null };
  const heartbeatFreshPercent = percent(fleet.heartbeat_fresh, fleet.fleet_total);
  const telemetryFreshPercent = percent(fleet.telemetry_fresh, fleet.fleet_total);
  const queueHealthyPercent = percent(fleet.queue_healthy, fleet.fleet_total);
  const commandSuccessPercent = percent(commands.success, commands.total);
  const commandP95Ms = Math.round(commands.p95_ms ?? 0);
  const huntP95Ms = Math.round(huntRows[0]?.p95_ms ?? 0);
  const objectives: SocSloSnapshot["objectives"] = [
    {
      id: "heartbeat-freshness",
      label: "Heartbeat freshness",
      value: heartbeatFreshPercent,
      target: 99,
      unit: "percent",
      state: objectiveState(heartbeatFreshPercent, 99),
    },
    {
      id: "telemetry-freshness",
      label: "Telemetry freshness",
      value: telemetryFreshPercent,
      target: 97,
      unit: "percent",
      state: objectiveState(telemetryFreshPercent, 97),
    },
    {
      id: "queue-health",
      label: "Queue healthy",
      value: queueHealthyPercent,
      target: 99,
      unit: "percent",
      state: objectiveState(queueHealthyPercent, 99),
    },
    {
      id: "command-success",
      label: "Command terminal success",
      value: commandSuccessPercent,
      target: 95,
      unit: "percent",
      state: objectiveState(commandSuccessPercent, 95),
    },
    {
      id: "command-p95",
      label: "Command completion p95",
      value: commandP95Ms,
      target: 30_000,
      unit: "ms",
      state: objectiveState(commandP95Ms, 30_000, true),
    },
    {
      id: "hunt-p95",
      label: "Hunt query p95",
      value: huntP95Ms,
      target: 2_000,
      unit: "ms",
      state: objectiveState(huntP95Ms, 2_000, true),
    },
  ];
  const states = objectives.map((item) => item.state);
  const overallState = states.includes("breached") ? "breached" : states.includes("degraded") ? "degraded" : "healthy";
  return {
    generatedAt: new Date().toISOString(),
    windowMinutes: window,
    fleetTotal: fleet.fleet_total,
    heartbeatFreshPercent,
    telemetryFreshPercent,
    queueHealthyPercent,
    commandSuccessPercent,
    commandP95Ms,
    huntP95Ms,
    apiTargetMs: 750,
    overallState,
    objectives,
  };
}
