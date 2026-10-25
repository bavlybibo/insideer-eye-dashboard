import "server-only";

import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import type { ManagedAgentRecord } from "@/types/agent-control-plane";
import type { PolicyRolloutRecord, PolicyVersionRecord } from "@/types/soc";
import type { EntityScope } from "@/types/tenancy";

export async function persistPublishedPolicyVersion(input: {
  scope: EntityScope;
  policyId: string;
  actorId: string;
  observedAt: string;
  versionRecord: PolicyVersionRecord;
  rollout: PolicyRolloutRecord;
  agents: ManagedAgentRecord[];
}) {
  const sql = getPostgresClient();
  await withRlsScope(sql, input.scope, async (transaction) => {
    await transaction`
      update agent_policy_versions set state='superseded'
      where tenant_id=${input.scope.tenantId}
        and organization_id=${input.scope.organizationId}
        and environment_id=${input.scope.environmentId}
        and policy_id=${input.policyId}
        and state='published'
    `;
    await transaction`
      insert into agent_policy_versions (
        tenant_id, organization_id, environment_id, policy_id, version, state,
        created_by, created_at, published_at, record
      ) values (
        ${input.scope.tenantId}, ${input.scope.organizationId}, ${input.scope.environmentId},
        ${input.policyId}, ${input.versionRecord.version}, 'published', ${input.actorId}, ${input.observedAt},
        ${input.observedAt}, ${transaction.json(input.versionRecord)}
      )
      on conflict (tenant_id, organization_id, environment_id, policy_id, version)
      do update set state='published', record=excluded.record, published_at=excluded.published_at
    `;
    await transaction`
      insert into agent_policy_rollouts (
        tenant_id, organization_id, environment_id, id, policy_id, version, strategy, state,
        requested_by, target_count, acknowledged_count, failed_count, created_at, updated_at, record
      ) values (
        ${input.scope.tenantId}, ${input.scope.organizationId}, ${input.scope.environmentId},
        ${input.rollout.id}, ${input.rollout.policyId}, ${input.rollout.version}, ${input.rollout.strategy}, ${input.rollout.state},
        ${input.rollout.requestedBy}, ${input.rollout.targetCount}, 0, 0, ${input.rollout.createdAt}, ${input.rollout.updatedAt},
        ${transaction.json(input.rollout)}
      )
    `;
    for (const agent of input.agents) {
      const target = {
        rolloutId: input.rollout.id,
        agentId: agent.id,
        deviceId: agent.deviceId,
        expectedVersion: input.versionRecord.version,
        state: "pending",
        createdAt: input.observedAt,
        updatedAt: input.observedAt,
      };
      await transaction`
        insert into agent_policy_rollout_targets (
          tenant_id, organization_id, environment_id, rollout_id, agent_id, device_id,
          expected_version, state, created_at, updated_at, record
        ) values (
          ${input.scope.tenantId}, ${input.scope.organizationId}, ${input.scope.environmentId},
          ${input.rollout.id}, ${agent.id}, ${agent.deviceId}, ${input.versionRecord.version}, 'pending',
          ${input.observedAt}, ${input.observedAt}, ${transaction.json(target)}
        )
      `;
    }
  });
}

export async function loadPolicyVersions(scope: EntityScope, policyId?: string) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => policyId
    ? tx<{ record: PolicyVersionRecord }[]>`
        select record from agent_policy_versions where policy_id=${policyId}
        order by version desc limit 100
      `
    : tx<{ record: PolicyVersionRecord }[]>`
        select record from agent_policy_versions
        order by created_at desc limit 200
      `);
}

export async function loadPolicyRollouts(scope: EntityScope, policyId?: string) {
  const sql = getPostgresClient();
  const rows = await withRlsScope(sql, scope, async (tx) => policyId
    ? tx<{ record: PolicyRolloutRecord; id: string; version: number; target_count: number }[]>`
        select record, id, version, target_count from agent_policy_rollouts where policy_id=${policyId}
        order by created_at desc limit 100
      `
    : tx<{ record: PolicyRolloutRecord; id: string; version: number; target_count: number }[]>`
        select record, id, version, target_count from agent_policy_rollouts
        order by created_at desc limit 200
      `);

  const result: Array<{
    record: PolicyRolloutRecord;
    id: string;
    version: number;
    targetCount: number;
    targetStates: string[];
  }> = [];
  for (const row of rows) {
    const targetRows = await withRlsScope(sql, scope, (tx) => tx<{ state: string }[]>`
      select case
        when a.policy_version = ${String(row.version)} and a.policy_state = 'acknowledged' then 'acknowledged'
        when a.policy_state = 'failed' then 'failed'
        else 'pending'
      end as state
      from agent_policy_rollout_targets t
      join managed_agents a on a.tenant_id=t.tenant_id and a.organization_id=t.organization_id and a.environment_id=t.environment_id and a.id=t.agent_id
      where t.rollout_id=${row.id}
    `);
    result.push({
      record: row.record,
      id: row.id,
      version: row.version,
      targetCount: row.target_count,
      targetStates: targetRows.map((target) => target.state),
    });
  }
  return result;
}

export async function upsertPolicyOverrideVersion(input: {
  scope: EntityScope;
  policyId: string;
  currentAgentVersion: number;
  controls: import("@/types/agent-policy-authoring").EditableAgentPolicy;
  actorId: string;
  observedAt: string;
}) {
  const sql = getPostgresClient();
  return withRlsScope(sql, input.scope, async (tx) => {
    const rows = await tx<{ version: number }[]>`
      select version from agent_policy_overrides
      where policy_id = ${input.policyId}
      limit 1
    `;
    const next = Math.max(rows[0]?.version ?? 0, input.currentAgentVersion) + 1;
    await tx`
      insert into agent_policy_overrides (
        tenant_id, organization_id, environment_id, policy_id, version,
        risk, capabilities, privacy, performance, ai_governance, sensitive_data_guard, endpoint_operations,
        device_controls, dashboard_controls, updated_by, updated_at
      ) values (
        ${input.scope.tenantId}, ${input.scope.organizationId}, ${input.scope.environmentId},
        ${input.policyId}, ${next}, ${tx.json(input.controls.risk)},
        ${tx.json(input.controls.capabilities)}, ${tx.json(input.controls.privacy)}, ${tx.json(input.controls.performance)},
        ${tx.json(input.controls.aiGovernance)}, ${tx.json(input.controls.sensitiveDataGuard)}, ${tx.json(input.controls.endpointOperations)},
        ${tx.json(input.controls.deviceControls)}, ${tx.json(input.controls.dashboardControls)},
        ${input.actorId}, ${input.observedAt}
      )
      on conflict (tenant_id, organization_id, environment_id, policy_id)
      do update set version = excluded.version, risk = excluded.risk,
        capabilities = excluded.capabilities, privacy = excluded.privacy, performance = excluded.performance,
        ai_governance = excluded.ai_governance, sensitive_data_guard = excluded.sensitive_data_guard, endpoint_operations = excluded.endpoint_operations,
        device_controls = excluded.device_controls, dashboard_controls = excluded.dashboard_controls,
        updated_by = excluded.updated_by, updated_at = excluded.updated_at
    `;
    return next;
  });
}
