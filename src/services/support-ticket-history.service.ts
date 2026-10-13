import "server-only";

import { randomUUID } from "node:crypto";
import type { Sql } from "postgres";

import type { SupportTicket, SupportTicketHistoryEntry } from "@/types/support";
import type { EntityScope } from "@/types/tenancy";

export type SupportHistoryActor = { id?: string; name: string };

export async function appendSupportTicketHistory(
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
