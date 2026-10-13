import "server-only";

import { randomUUID } from "node:crypto";
import type { Sql } from "postgres";

import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import { supportTicketFromRow, type TicketRow } from "@/persistence/support/row-mappers";
import type { SupportTicket, SupportTicketHistoryEntry } from "@/types/support";
import type { EntityScope } from "@/types/tenancy";

export type SupportHistoryActor = { id?: string; name: string };

export type SupportTicketTransaction = {
  ticket: SupportTicket;
  resolveAssignee: (assigneeIamUserId?: string) => Promise<{ id: string; name: string } | undefined>;
  persist: (ticket: SupportTicket) => Promise<void>;
  appendHistory: (
    ticket: SupportTicket,
    actor: SupportHistoryActor,
    action: SupportTicketHistoryEntry["action"],
    summary: string,
    fields?: Partial<Pick<SupportTicketHistoryEntry, "fromState" | "toState" | "fromTeam" | "toTeam" | "assigneeIamUserId">>,
  ) => Promise<SupportTicketHistoryEntry>;
  bumpAgentRevision: (agentId: string) => Promise<void>;
  hasActiveRemoteSession: () => Promise<boolean>;
  insertInternalNote: (input: { actorId: string; actorName: string; body: string; createdAt: string }) => Promise<string>;
};

async function lockedTicket(tx: Sql, ticketId: string) {
  const rows = await tx<TicketRow[]>`select * from support_tickets where id=${ticketId} limit 1 for update`;
  if (!rows[0]) throw new Error("Support request was not found.");
  return supportTicketFromRow(rows[0]);
}

async function persistTicket(tx: Sql, ticket: SupportTicket) {
  // Normalized columns are authoritative. `record` remains a compatibility snapshot only.
  await tx`
    update support_tickets set
      state=${ticket.state}, priority=${ticket.priority}, owner=${ticket.owner}, assigned_team=${ticket.assignedTeam},
      assignee_iam_user_id=${ticket.assigneeIamUserId ?? null}, first_response_due_at=${ticket.firstResponseDueAt},
      resolution_due_at=${ticket.resolutionDueAt}, first_responded_at=${ticket.firstRespondedAt ?? null},
      resolved_at=${ticket.resolvedAt ?? null}, closed_at=${ticket.closedAt ?? null}, sla_paused_at=${ticket.slaPausedAt ?? null},
      sla_paused_seconds=${ticket.slaPausedSeconds}, resolution_code=${ticket.resolutionCode ?? null},
      resolution_summary=${ticket.resolutionSummary ?? null}, reopen_count=${ticket.reopenCount}, reopened_at=${ticket.reopenedAt ?? null},
      escalated_at=${ticket.escalatedAt ?? null}, escalation_reason=${ticket.escalationReason ?? null},
      requires_employee_action=${ticket.requiresEmployeeAction}, unread_messages=${ticket.unreadMessages},
      record=${tx.json(ticket)}, updated_at=${ticket.updatedAt}
    where id=${ticket.id}
  `;
}

async function appendHistory(
  tx: Sql,
  scope: EntityScope,
  ticket: SupportTicket,
  actor: SupportHistoryActor,
  action: SupportTicketHistoryEntry["action"],
  summary: string,
  fields: Partial<Pick<SupportTicketHistoryEntry, "fromState" | "toState" | "fromTeam" | "toTeam" | "assigneeIamUserId">> = {},
) {
  const entry: SupportTicketHistoryEntry = {
    ...scope,
    id: `SPH_${randomUUID().replaceAll("-", "")}`,
    ticketId: ticket.id,
    action,
    actorIamUserId: actor.id,
    actorName: actor.name,
    summary,
    ...fields,
    createdAt: new Date().toISOString(),
  };
  await tx`
    insert into support_ticket_history (
      id,tenant_id,organization_id,environment_id,ticket_id,action,actor_iam_user_id,actor_name,summary,
      from_state,to_state,from_team,to_team,assignee_iam_user_id,created_at
    ) values (
      ${entry.id},${entry.tenantId},${entry.organizationId},${entry.environmentId},${entry.ticketId},${entry.action},
      ${entry.actorIamUserId ?? null},${entry.actorName},${entry.summary},${entry.fromState ?? null},${entry.toState ?? null},
      ${entry.fromTeam ?? null},${entry.toTeam ?? null},${entry.assigneeIamUserId ?? null},${entry.createdAt}
    )
  `;
  return entry;
}

export async function withSupportTicketTransaction<T>(scope: EntityScope, ticketId: string, operation: (repository: SupportTicketTransaction) => Promise<T>) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const ticket = await lockedTicket(tx, ticketId);
    const repository: SupportTicketTransaction = {
      ticket,
      resolveAssignee: async (assigneeIamUserId) => {
        if (!assigneeIamUserId) return undefined;
        const rows = await tx<{ id: string; display_name: string; active: boolean; role: string }[]>`
          select id,display_name,active,role from iam_users where id=${assigneeIamUserId} limit 1
        `;
        const user = rows[0];
        if (!user || !user.active) throw new Error("Selected support assignee is not an active IAM user.");
        if (!["super_admin", "it_admin", "soc_analyst", "it_operator"].includes(user.role)) {
          throw new Error("Selected IAM user is not eligible for support assignment.");
        }
        return { id: user.id, name: user.display_name };
      },
      persist: (next) => persistTicket(tx, next),
      appendHistory: (next, actor, action, summary, fields) => appendHistory(tx, scope, next, actor, action, summary, fields),
      bumpAgentRevision: async (agentId) => {
        await tx`
          insert into agent_support_revisions (tenant_id,organization_id,environment_id,agent_id,revision,updated_at)
          values (${scope.tenantId},${scope.organizationId},${scope.environmentId},${agentId},1,now())
          on conflict (tenant_id,agent_id) do update set revision=agent_support_revisions.revision+1,updated_at=now()
        `;
      },
      hasActiveRemoteSession: async () => {
        const rows = await tx<{ id: string }[]>`
          select id from remote_support_sessions
          where ticket_id=${ticketId} and state in ('requested','waiting_for_consent','active','paused') limit 1
        `;
        return Boolean(rows[0]);
      },
      insertInternalNote: async ({ actorId, actorName, body, createdAt }) => {
        const noteId = `SPN_${randomUUID().replaceAll("-", "")}`;
        await tx`
          insert into support_internal_notes (
            id,tenant_id,organization_id,environment_id,ticket_id,author_iam_user_id,author_name,body,created_at
          ) values (${noteId},${scope.tenantId},${scope.organizationId},${scope.environmentId},${ticket.id},${actorId},${actorName},${body},${createdAt})
        `;
        return noteId;
      },
    };
    return operation(repository);
  });
}
