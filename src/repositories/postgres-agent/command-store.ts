import type { Sql } from "postgres";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";

import { RepositoryError } from "@/repositories/repository-error";
import { readRecord } from "@/repositories/postgres-agent/record";
import type { AgentCommand, AgentCommandTimelineEvent, AgentCommandResultCommit } from "@/types/agent-control-plane";
import type { SecurityAuditEvent } from "@/types/insider-risk";
import type { EntityScope } from "@/types/tenancy";

async function insertCommandEvent(sql: Sql, event: AgentCommandTimelineEvent) {
  await sql`
    insert into agent_command_events (
      id, command_id, agent_id, tenant_id, organization_id, environment_id,
      previous_state, new_state, actor_type, actor_id, reason, observed_at, record
    ) values (
      ${event.id}, ${event.commandId}, ${event.agentId}, ${event.tenantId},
      ${event.organizationId}, ${event.environmentId}, ${event.previousState ?? null},
      ${event.newState}, ${event.actorType}, ${event.actorId}, ${event.reason},
      ${event.observedAt}, ${sql.json(event)}
    ) on conflict (tenant_id, id) do nothing
  `;
}

export async function createCommand(sql: Sql, command: AgentCommand, event: AgentCommandTimelineEvent) {
  const rows = await sql<{ record: unknown }[]>`
    insert into agent_commands (
      id, agent_id, tenant_id, organization_id, environment_id, command_type,
      state, reason, parameters, requested_by, approved_by, idempotency_key,
      created_at, approved_at, queued_at, delivered_at, acknowledged_at,
      started_at, verification_started_at, completed_at, failed_at, cancelled_at,
      expires_at, agent_result, failure_reason, verification_summary,
      verification_hash, audit_reference, version, record, updated_at
    ) values (
      ${command.id}, ${command.agentId}, ${command.tenantId}, ${command.organizationId},
      ${command.environmentId}, ${command.commandType}, ${command.state}, ${command.reason},
      ${sql.json(command.parameters)}, ${command.requestedBy}, ${command.approvedBy ?? null},
      ${command.idempotencyKey}, ${command.createdAt}, ${command.approvedAt ?? null},
      ${command.queuedAt ?? null}, ${command.deliveredAt ?? null},
      ${command.acknowledgedAt ?? null}, ${command.startedAt ?? null},
      ${command.verificationStartedAt ?? null}, ${command.completedAt ?? null},
      ${command.failedAt ?? null}, ${command.cancelledAt ?? null}, ${command.expiresAt},
      ${command.agentResult ? sql.json(command.agentResult) : null}, ${command.failureReason ?? null},
      ${command.verificationSummary ?? null}, ${command.verificationHash ?? null},
      ${command.auditReference}, ${command.version}, ${sql.json(command)}, ${command.updatedAt}
    )
    on conflict (tenant_id, idempotency_key) do nothing
    returning record
  `;

  if (!rows[0]) {
    const existing = await sql<{ record: unknown }[]>`
      select record from agent_commands
      where tenant_id = ${command.tenantId} and idempotency_key = ${command.idempotencyKey}
      limit 1
    `;
    const existingCommand = readRecord<AgentCommand>(existing[0]);
    if (!existingCommand) {
      throw new RepositoryError("IDEMPOTENCY_CONFLICT", "Command idempotency conflict.");
    }
    return { created: false, command: existingCommand };
  }

  await insertCommandEvent(sql, event);
  return { created: true, command: rows[0].record as AgentCommand };
}

export async function getCommand(sql: Sql, scope: EntityScope, commandId: string) {
  const rows = await sql<{ record: unknown }[]>`
    select record from agent_commands
    where tenant_id = ${scope.tenantId}
      and organization_id = ${scope.organizationId}
      and environment_id = ${scope.environmentId}
      and id = ${commandId}
    limit 1
  `;
  return readRecord<AgentCommand>(rows[0]);
}

export async function listCommands(sql: Sql, scope: EntityScope, agentId?: string, limit = 250) {
  const rows = await sql<{ record: unknown }[]>`
    select record from agent_commands
    where tenant_id = ${scope.tenantId}
      and organization_id = ${scope.organizationId}
      and environment_id = ${scope.environmentId}
      and (${agentId ?? null}::text is null or agent_id = ${agentId ?? null})
    order by created_at desc
    limit ${limit}
  `;
  return rows.map((row) => row.record as AgentCommand);
}

export async function listDeliverableCommands(
  sql: Sql,
  agentId: string,
  after?: string,
  limit = 10,
  deliveryLeaseSeconds = 60,
) {
  const boundedLimit = Math.max(1, Math.min(limit, 50));
  const rows = await sql<{ record: unknown }[]>`
    with candidates as (
      select id
      from agent_commands
      where agent_id = ${agentId}
        and state in ('approved', 'queued', 'delivered')
        and (delivery_lease_until is null or delivery_lease_until <= now())
        and (${after ?? null}::timestamptz is null or updated_at > ${after ?? null})
      order by created_at asc
      for update skip locked
      limit ${boundedLimit}
    ), claimed as (
      update agent_commands command
      set delivery_lease_until = now() + make_interval(secs => ${deliveryLeaseSeconds})
      from candidates
      where command.id = candidates.id
      returning command.record
    )
    select record from claimed
  `;
  return rows.map((row) => row.record as AgentCommand);
}

export async function transitionCommand(
  sql: Sql,
  input: {
    commandId: string;
    agentId: string;
    expectedVersion: number;
    next: AgentCommand;
    event: AgentCommandTimelineEvent;
  },
) {
  const rows = await sql<{ record: unknown }[]>`
    update agent_commands
    set state = ${input.next.state}, approved_by = ${input.next.approvedBy ?? null},
        approved_at = ${input.next.approvedAt ?? null}, queued_at = ${input.next.queuedAt ?? null},
        delivered_at = ${input.next.deliveredAt ?? null}, acknowledged_at = ${input.next.acknowledgedAt ?? null},
        started_at = ${input.next.startedAt ?? null}, verification_started_at = ${input.next.verificationStartedAt ?? null},
        completed_at = ${input.next.completedAt ?? null}, failed_at = ${input.next.failedAt ?? null},
        cancelled_at = ${input.next.cancelledAt ?? null}, agent_result = ${input.next.agentResult ? sql.json(input.next.agentResult) : null},
        failure_reason = ${input.next.failureReason ?? null}, verification_summary = ${input.next.verificationSummary ?? null},
        verification_hash = ${input.next.verificationHash ?? null}, version = ${input.next.version},
        record = ${sql.json(input.next)}, updated_at = ${input.next.updatedAt}
    where id = ${input.commandId} and agent_id = ${input.agentId} and version = ${input.expectedVersion}
    returning record
  `;
  if (!rows[0]) {
    throw new RepositoryError("VERSION_CONFLICT", "Command version changed or command was not found.");
  }
  await insertCommandEvent(sql, input.event);
  return rows[0].record as AgentCommand;
}

export async function listCommandEvents(sql: Sql, scope: EntityScope, commandId?: string, agentId?: string) {
  const rows = await sql<{ record: unknown }[]>`
    select record from agent_command_events
    where tenant_id = ${scope.tenantId}
      and organization_id = ${scope.organizationId}
      and environment_id = ${scope.environmentId}
      and (${commandId ?? null}::text is null or command_id = ${commandId ?? null})
      and (${agentId ?? null}::text is null or agent_id = ${agentId ?? null})
    order by observed_at asc
  `;
  return rows.map((row) => row.record as AgentCommandTimelineEvent);
}

async function insertAuditRecord(tx: Sql, event: SecurityAuditEvent) {
  await tx`
      insert into security_audit_events (
        id, tenant_id, organization_id, environment_id, event_type,
        actor_id, occurred_at, outcome, record
      ) values (
        ${event.id}, ${event.tenantId}, ${event.organizationId}, ${event.environmentId},
        ${event.type}, ${event.actorId ?? null}, ${event.occurredAt}, ${event.outcome},
        ${tx.json(event)}
      ) on conflict (tenant_id, id) do nothing
    `;
  return event;
}

export async function createAuditEvent(sql: Sql, event: SecurityAuditEvent) {
  return withRlsScope(sql, event, (tx) => insertAuditRecord(tx, event));
}

// Called only inside the repository's scoped transaction. A failure in any
// transition, timeline insert or authoritative audit rolls back the whole result.
export async function commitCommandResult(sql: Sql, input: AgentCommandResultCommit) {
  const initial = input.initial;
  const scopeMatches = (value: { tenantId: string; organizationId: string; environmentId: string }) =>
    value.tenantId === initial.tenantId &&
    value.organizationId === initial.organizationId &&
    value.environmentId === initial.environmentId;
  const states = input.transitions.map((step) => step.next.state);
  const expected =
    initial.state === "acknowledged" ? ["running", "verifying"] : initial.state === "running" ? ["verifying"] : [];
  const terminal = states.at(-1);
  if (
    !expected.length ||
    states.length !== expected.length + 1 ||
    expected.some((state, index) => states[index] !== state) ||
    (terminal !== "completed" && terminal !== "failed")
  )
    throw new RepositoryError("VALIDATION_ERROR", "Invalid result commit sequence.");
  let version = initial.version;
  let previous = initial.state;
  for (const step of input.transitions) {
    if (
      step.commandId !== initial.id ||
      step.agentId !== initial.agentId ||
      step.expectedVersion !== version ||
      step.next.id !== initial.id ||
      step.next.agentId !== initial.agentId ||
      !scopeMatches(step.next) ||
      !scopeMatches(step.event) ||
      step.next.version !== version + 1 ||
      step.event.commandId !== initial.id ||
      step.event.agentId !== initial.agentId ||
      step.event.previousState !== previous ||
      step.event.newState !== step.next.state
    )
      throw new RepositoryError("VERSION_CONFLICT", "Result commit identity, scope or version mismatch.");
    version = step.next.version;
    previous = step.next.state;
  }
  if (
    !scopeMatches(input.audit) ||
    input.audit.actorId !== initial.agentId ||
    input.audit.targetId !== initial.id ||
    input.audit.type !== (terminal === "completed" ? "agent.command.completed" : "agent.command.failed") ||
    input.audit.outcome !== (terminal === "completed" ? "success" : "failure")
  )
    throw new RepositoryError("VALIDATION_ERROR", "Result audit does not match the commit.");
  let completed = initial;
  for (const step of input.transitions) completed = await transitionCommand(sql, step);
  await insertAuditRecord(sql, input.audit);
  return completed;
}
