import "server-only";

import { getAgentControlPlaneRepository } from "@/repositories/agent-control-plane.repository.factory";
import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import { createAgentCommand } from "@/services/agent-control-plane/command.service";
import { auditAgentControlPlaneEvent } from "@/services/agent-control-plane/audit";
import { createAgentControlPlaneId } from "@/services/agent-control-plane/shared";
import type { FleetResponseCampaign, FleetResponseCreateInput, FleetResponseTarget } from "@/types/soc";
import type { EntityScope } from "@/types/tenancy";
import type { SessionUser } from "@/types/user";

const MAX_TARGETS = 50;

function campaignState(targets: FleetResponseTarget[]): FleetResponseCampaign["state"] {
  if (!targets.length) return "draft";
  const failed = targets.filter((target) => target.state === "failed").length;
  const completed = targets.filter((target) => target.state === "completed").length;
  if (failed === targets.length) return "failed";
  if (completed === targets.length) return "completed";
  if (failed > 0) return "partial";
  return "queued";
}

export async function createFleetResponseCampaign(input: {
  scope: EntityScope;
  actor: SessionUser;
  payload: FleetResponseCreateInput;
  correlationId: string;
}) {
  const repository = getAgentControlPlaneRepository();
  const uniqueAgentIds = [...new Set(input.payload.agentIds)].slice(0, MAX_TARGETS);
  const agents = await repository.listAgents(input.scope, 1000);
  const selected = uniqueAgentIds.map((id) => agents.find((agent) => agent.id === id)).filter(Boolean);
  if (selected.length !== uniqueAgentIds.length) throw new Error("One or more selected Agents are outside the current scope or no longer enrolled.");

  const now = new Date().toISOString();
  const campaignId = createAgentControlPlaneId("fleet_response");
  const targets: FleetResponseTarget[] = [];

  for (const agent of selected) {
    if (!agent) continue;
    if (input.payload.dryRun) {
      targets.push({ agentId: agent.id, deviceId: agent.deviceId, state: "dry_run" });
      continue;
    }
    try {
      const command = await createAgentCommand({
        scope: input.scope,
        agentId: agent.id,
        actor: input.actor,
        correlationId: input.correlationId,
        command: {
          commandType: input.payload.commandType,
          reason: input.payload.reason,
          parameters: input.payload.parameters ?? {},
          idempotencyKey: `${campaignId}:${agent.id}`,
          expiresInMinutes: input.payload.expiresInMinutes,
        },
      });
      targets.push({ agentId: agent.id, deviceId: agent.deviceId, state: command.state, commandId: command.id });
    } catch (error) {
      targets.push({
        agentId: agent.id,
        deviceId: agent.deviceId,
        state: "failed",
        failureReason: error instanceof Error ? error.message : "Command creation failed.",
      });
    }
  }

  const campaign: FleetResponseCampaign = {
    ...input.scope,
    id: campaignId,
    name: input.payload.name,
    commandType: input.payload.commandType,
    state: input.payload.dryRun ? "draft" : campaignState(targets),
    reason: input.payload.reason,
    requestedBy: input.actor.id,
    dryRun: input.payload.dryRun,
    targetCount: targets.length,
    queuedCount: targets.filter((target) => ["queued", "approved", "delivered", "acknowledged", "running", "verifying"].includes(target.state)).length,
    approvalPendingCount: targets.filter((target) => target.state === "approval_pending").length,
    completedCount: targets.filter((target) => target.state === "completed").length,
    failedCount: targets.filter((target) => target.state === "failed").length,
    createdAt: now,
    updatedAt: now,
  };

  const sql = getPostgresClient();
  await withRlsScope(sql, input.scope, async (transaction) => {
    await transaction`
      insert into soc_response_campaigns (
        tenant_id, organization_id, environment_id, id, name, command_type, state,
        reason, requested_by, dry_run, target_count, queued_count, approval_pending_count,
        completed_count, failed_count, created_at, updated_at, record
      ) values (
        ${campaign.tenantId}, ${campaign.organizationId}, ${campaign.environmentId}, ${campaign.id},
        ${campaign.name}, ${campaign.commandType}, ${campaign.state}, ${campaign.reason},
        ${campaign.requestedBy}, ${campaign.dryRun}, ${campaign.targetCount}, ${campaign.queuedCount},
        ${campaign.approvalPendingCount}, ${campaign.completedCount}, ${campaign.failedCount},
        ${campaign.createdAt}, ${campaign.updatedAt}, ${transaction.json(campaign)}
      )
    `;
    for (const target of targets) {
      await transaction`
        insert into soc_response_campaign_targets (
          tenant_id, organization_id, environment_id, campaign_id, agent_id, device_id,
          state, command_id, failure_reason, created_at, updated_at, record
        ) values (
          ${input.scope.tenantId}, ${input.scope.organizationId}, ${input.scope.environmentId},
          ${campaign.id}, ${target.agentId}, ${target.deviceId}, ${target.state},
          ${target.commandId ?? null}, ${target.failureReason ?? null}, ${now}, ${now}, ${transaction.json(target)}
        )
      `;
    }
  });

  await auditAgentControlPlaneEvent({
    ...input.scope,
    type: "soc.fleet_response.created",
    actorId: input.actor.id,
    actorType: "user",
    targetId: campaign.id,
    correlationId: input.correlationId,
    outcome: input.payload.dryRun ? "pending" : campaign.failedCount ? "pending" : "success",
    details: {
      commandType: campaign.commandType,
      dryRun: campaign.dryRun,
      targetCount: campaign.targetCount,
      approvalPendingCount: campaign.approvalPendingCount,
      failedCount: campaign.failedCount,
    },
  });

  return { campaign, targets };
}

export async function listFleetResponseCampaigns(scope: EntityScope, limit = 100) {
  const sql = getPostgresClient();
  const rows = await withRlsScope(sql, scope, (tx) => tx<{
    record: FleetResponseCampaign;
    dry_run: boolean;
    target_count: number;
    queued_count: number;
    approval_pending_count: number;
    completed_count: number;
    failed_count: number;
  }[]>`
    select
      c.record,
      c.dry_run,
      count(t.agent_id)::int as target_count,
      count(*) filter (where coalesce(cmd.state, t.state) in ('queued','approved','delivered','acknowledged','running','verifying'))::int as queued_count,
      count(*) filter (where coalesce(cmd.state, t.state) = 'approval_pending')::int as approval_pending_count,
      count(*) filter (where coalesce(cmd.state, t.state) = 'completed')::int as completed_count,
      count(*) filter (where coalesce(cmd.state, t.state) in ('failed','cancelled','expired'))::int as failed_count
    from soc_response_campaigns c
    left join soc_response_campaign_targets t
      on t.tenant_id=c.tenant_id and t.campaign_id=c.id
    left join agent_commands cmd
      on cmd.tenant_id=t.tenant_id and cmd.id=t.command_id
    where c.tenant_id=${scope.tenantId}
      and c.organization_id=${scope.organizationId}
      and c.environment_id=${scope.environmentId}
    group by c.tenant_id, c.id, c.record, c.dry_run, c.created_at
    order by c.created_at desc
    limit ${Math.min(limit, 200)}
  `);

  return rows.map((row) => {
    const targetCount = row.target_count;
    let state: FleetResponseCampaign["state"] = row.record.state;
    if (!row.dry_run) {
      if (targetCount > 0 && row.completed_count === targetCount) state = "completed";
      else if (targetCount > 0 && row.failed_count === targetCount) state = "failed";
      else if (row.failed_count > 0 && row.completed_count + row.failed_count === targetCount) state = "partial";
      else if (row.queued_count > 0 || row.approval_pending_count > 0) state = "running";
    }
    return {
      ...row.record,
      state,
      targetCount,
      queuedCount: row.queued_count,
      approvalPendingCount: row.approval_pending_count,
      completedCount: row.completed_count,
      failedCount: row.failed_count,
    };
  });
}
