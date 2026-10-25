import type { Sql } from "postgres";

import { supportIso } from "@/services/support-query.shared";
import type { SupportAssignee, SupportInternalNote, SupportTicketHistoryEntry } from "@/types/support";

export async function getSupportTicketCollaboration(tx: Sql, ticketId: string) {
  const [noteRows, historyRows, assigneeRows] = await Promise.all([
    tx<{
      id: string; tenant_id: string; organization_id: string; environment_id: string; ticket_id: string;
      author_iam_user_id: string; author_name: string; body: string; created_at: string | Date;
    }[]>`
      select id,tenant_id,organization_id,environment_id,ticket_id,author_iam_user_id,author_name,body,created_at
      from support_internal_notes where ticket_id=${ticketId}
      order by created_at desc, id desc limit 100
    `,
    tx<{
      id: string; tenant_id: string; organization_id: string; environment_id: string; ticket_id: string;
      action: SupportTicketHistoryEntry["action"]; actor_iam_user_id: string | null; actor_name: string; summary: string;
      from_state: SupportTicketHistoryEntry["fromState"] | null; to_state: SupportTicketHistoryEntry["toState"] | null;
      from_team: SupportTicketHistoryEntry["fromTeam"] | null; to_team: SupportTicketHistoryEntry["toTeam"] | null;
      assignee_iam_user_id: string | null; created_at: string | Date;
    }[]>`
      select id,tenant_id,organization_id,environment_id,ticket_id,action,actor_iam_user_id,actor_name,summary,
             from_state,to_state,from_team,to_team,assignee_iam_user_id,created_at
      from support_ticket_history where ticket_id=${ticketId}
      order by created_at desc, id desc limit 150
    `,
    tx<{ id: string; display_name: string; email: string; role: string }[]>`
      select id,display_name,email,role from iam_users
      where active=true and role in ('super_admin','it_admin','soc_analyst','it_operator')
      order by display_name asc limit 250
    `,
  ]);

  const internalNotes: SupportInternalNote[] = noteRows.map((row) => ({
    tenantId: row.tenant_id,
    organizationId: row.organization_id,
    environmentId: row.environment_id,
    id: row.id,
    ticketId: row.ticket_id,
    authorIamUserId: row.author_iam_user_id,
    authorName: row.author_name,
    body: row.body,
    createdAt: supportIso(row.created_at)!,
  }));

  const history: SupportTicketHistoryEntry[] = historyRows.map((row) => ({
    tenantId: row.tenant_id,
    organizationId: row.organization_id,
    environmentId: row.environment_id,
    id: row.id,
    ticketId: row.ticket_id,
    action: row.action,
    actorIamUserId: row.actor_iam_user_id ?? undefined,
    actorName: row.actor_name,
    summary: row.summary,
    fromState: row.from_state ?? undefined,
    toState: row.to_state ?? undefined,
    fromTeam: row.from_team ?? undefined,
    toTeam: row.to_team ?? undefined,
    assigneeIamUserId: row.assignee_iam_user_id ?? undefined,
    createdAt: supportIso(row.created_at)!,
  }));

  const assignees: SupportAssignee[] = assigneeRows.map((row) => ({
    id: row.id,
    name: row.display_name,
    email: row.email,
    role: row.role,
  }));
  return { internalNotes, history, assignees };
}
