import "server-only";

import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import { auditAgentControlPlaneEvent } from "@/services/agent-control-plane/audit";
import type { UpdateRingAssignment, UpdateRingName } from "@/types/soc";
import type { EntityScope } from "@/types/tenancy";

type RingDbRow = {
  id: string;
  device_id: string;
  hostname: string;
  version: string;
  heartbeat_record: Record<string, unknown> | null;
  desired_ring: UpdateRingName | null;
  target_version: string | null;
  assigned_by: string | null;
  assigned_at: string | null;
  updated_at: string | null;
};

function observedRing(record: Record<string, unknown> | null) {
  const enterprise = record?.enterprise;
  if (!enterprise || typeof enterprise !== "object") return undefined;
  const value = (enterprise as Record<string, unknown>).updateRing;
  return typeof value === "string" && value.trim() ? value : undefined;
}

function state(desired: UpdateRingName | null, observed: string | undefined, target: string | null, currentVersion: string) {
  if (!desired) return "planned" as const;
  if (desired === "hold") return "blocked" as const;
  if (desired === observed && (!target || target === currentVersion)) return "aligned" as const;
  return "drifted" as const;
}

export async function getUpdateRingFleet(scope: EntityScope) {
  const sql = getPostgresClient();
  const rows = await withRlsScope(sql, scope, (tx) => tx<RingDbRow[]>`
    select
      a.id, a.device_id, a.hostname, a.version,
      hb.record as heartbeat_record,
      r.desired_ring, r.target_version, r.assigned_by, r.assigned_at, r.updated_at
    from managed_agents a
    left join lateral (
      select h.record
      from agent_heartbeats h
      where h.tenant_id=a.tenant_id and h.agent_id=a.id
      order by h.received_at desc
      limit 1
    ) hb on true
    left join agent_update_ring_assignments r
      on r.tenant_id=a.tenant_id and r.agent_id=a.id
    where a.tenant_id=${scope.tenantId}
      and a.organization_id=${scope.organizationId}
      and a.environment_id=${scope.environmentId}
    order by a.hostname asc
    limit 1000
  `);
  const assignments: UpdateRingAssignment[] = rows.map((row) => {
    const observed = observedRing(row.heartbeat_record);
    const desired = row.desired_ring ?? (observed as UpdateRingName | undefined) ?? "stable";
    return {
      ...scope,
      agentId: row.id,
      deviceId: row.device_id,
      hostname: row.hostname,
      desiredRing: desired,
      observedRing: observed,
      targetVersion: row.target_version ?? undefined,
      observedVersion: row.version,
      state: state(row.desired_ring, observed, row.target_version, row.version),
      assignedBy: row.assigned_by ?? "observed",
      assignedAt: row.assigned_at ?? new Date(0).toISOString(),
      updatedAt: row.updated_at ?? new Date().toISOString(),
    };
  });
  return {
    generatedAt: new Date().toISOString(),
    total: assignments.length,
    aligned: assignments.filter((item) => item.state === "aligned").length,
    drifted: assignments.filter((item) => item.state === "drifted").length,
    blocked: assignments.filter((item) => item.state === "blocked").length,
    assignments,
    deliveryModel: "desired-state only; endpoint ring remains deployment-config owned",
  };
}

export async function assignUpdateRing(input: {
  scope: EntityScope;
  actorId: string;
  agentIds: string[];
  desiredRing: UpdateRingName;
  targetVersion?: string;
  correlationId: string;
}) {
  const sql = getPostgresClient();
  const agents = await withRlsScope(sql, input.scope, (tx) => tx<{ id: string; device_id: string }[]>`
    select id, device_id from managed_agents where id = any(${input.agentIds}) limit 100
  `);
  if (!agents.length) throw new Error("No managed Agents matched the requested scope.");
  const now = new Date().toISOString();
  await withRlsScope(sql, input.scope, async (transaction) => {
    for (const agent of agents) {
      const record = {
        agentId: agent.id,
        deviceId: agent.device_id,
        desiredRing: input.desiredRing,
        targetVersion: input.targetVersion ?? null,
        assignedBy: input.actorId,
        assignedAt: now,
      };
      await transaction`
        insert into agent_update_ring_assignments (
          tenant_id, organization_id, environment_id, agent_id, device_id, desired_ring,
          target_version, state, assigned_by, assigned_at, updated_at, record
        ) values (
          ${input.scope.tenantId}, ${input.scope.organizationId}, ${input.scope.environmentId},
          ${agent.id}, ${agent.device_id}, ${input.desiredRing}, ${input.targetVersion ?? null},
          'planned', ${input.actorId}, ${now}, ${now}, ${transaction.json(record)}
        )
        on conflict (tenant_id, agent_id) do update set
          desired_ring=excluded.desired_ring,
          target_version=excluded.target_version,
          state='planned',
          assigned_by=excluded.assigned_by,
          assigned_at=excluded.assigned_at,
          updated_at=excluded.updated_at,
          record=excluded.record
      `;
    }
  });
  await auditAgentControlPlaneEvent({
    ...input.scope,
    type: "agent.update_ring.desired_state",
    actorId: input.actorId,
    actorType: "user",
    targetId: input.desiredRing,
    correlationId: input.correlationId,
    outcome: "success",
    details: { agentCount: agents.length, desiredRing: input.desiredRing, targetVersion: input.targetVersion ?? null },
  });
  return { accepted: agents.length, desiredRing: input.desiredRing, targetVersion: input.targetVersion };
}
