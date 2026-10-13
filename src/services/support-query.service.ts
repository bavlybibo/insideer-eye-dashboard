import "server-only";

import type { Sql } from "postgres";

import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import { getSupportTicketCollaboration } from "@/services/support-ticket-collaboration";
import {
  DEFAULT_MESSAGE_LIMIT,
  DEFAULT_QUEUE_LIMIT,
  MAX_MESSAGE_LIMIT,
  MAX_QUEUE_LIMIT,
  decodeSupportCursor,
  encodeSupportCursor,
  normalizeSupportLimit,
  supportIdentityFromRow,
  supportIso,
  supportMessageFromRow,
  supportSessionFromRow,
  supportTicketFromRow,
  type MessageCursor,
  type MessageRow,
  type QueueCursor,
  type SessionRow,
  type TicketRow,
} from "@/services/support-query.shared";
import type {
  SupportConversationPage,
  SupportQueueFilter,
  SupportQueueItem,
  SupportQueuePage,
  SupportQueueSummary,
  SupportTicketDetail,
} from "@/types/support";
import type { EntityScope } from "@/types/tenancy";

function priorityRankSql(tx: Sql) {
  return tx`case t.priority when 'urgent' then 0 when 'high' then 1 when 'normal' then 2 else 3 end`;
}

function stateRankSql(tx: Sql) {
  return tx`case t.state when 'waiting_on_it' then 0 when 'open' then 1 when 'triaged' then 2 when 'assigned' then 3 when 'in_progress' then 4 when 'waiting_on_employee' then 5 when 'resolved' then 6 else 7 end`;
}

function queueFilterSql(tx: Sql, filter: SupportQueueFilter) {
  if (filter === "needs_it") return tx`and t.state in ('waiting_on_it','open','triaged','assigned','in_progress')`;
  if (filter === "needs_employee") return tx`and (t.state='waiting_on_employee' or t.requires_employee_action=true)`;
  if (filter === "urgent") return tx`and t.priority in ('urgent','high')`;
  if (filter === "awaiting_read") return tx`and t.unread_messages > 0`;
  if (filter === "unassigned") return tx`and t.assignee_iam_user_id is null and t.state not in ('resolved','closed')`;
  if (filter === "sla_risk")
    return tx`and t.state not in ('resolved','closed') and t.sla_paused_at is null and (
    (t.first_responded_at is null and t.first_response_due_at <= now() + interval '1 hour')
    or t.resolution_due_at <= now() + interval '1 hour'
  )`;
  if (filter === "remote")
    return tx`and exists (
    select 1 from remote_support_sessions rs
    where rs.ticket_id=t.id and rs.state in ('requested','waiting_for_consent','active','paused')
  )`;
  return tx``;
}

async function supportSummary(tx: Sql): Promise<SupportQueueSummary> {
  const rows = await tx<
    {
      open_tickets: number;
      needs_it: number;
      needs_employee: number;
      urgent: number;
      unread: number;
      active_remote_sessions: number;
      unlinked_tickets: number;
      unassigned_tickets: number;
      sla_at_risk: number;
      sla_breached: number;
    }[]
  >`
    select
      count(*) filter (where state not in ('resolved','closed'))::int as open_tickets,
      count(*) filter (where state in ('waiting_on_it','open','triaged','assigned','in_progress'))::int as needs_it,
      count(*) filter (where state='waiting_on_employee' or requires_employee_action=true)::int as needs_employee,
      count(*) filter (where priority='urgent')::int as urgent,
      coalesce(sum(unread_messages),0)::int as unread,
      count(*) filter (where iam_user_id is null)::int as unlinked_tickets,
      count(*) filter (where assignee_iam_user_id is null and state not in ('resolved','closed'))::int as unassigned_tickets,
      count(*) filter (where state not in ('resolved','closed') and sla_paused_at is null and (
        (first_responded_at is null and first_response_due_at between now() and now() + interval '1 hour')
        or resolution_due_at between now() and now() + interval '1 hour'
      ))::int as sla_at_risk,
      count(*) filter (where state not in ('resolved','closed') and sla_paused_at is null and (
        (first_responded_at is null and first_response_due_at < now()) or resolution_due_at < now()
      ))::int as sla_breached,
      (select count(*)::int from remote_support_sessions where state in ('requested','waiting_for_consent','active','paused')) as active_remote_sessions
    from support_tickets
  `;
  const row = rows[0];
  return {
    openTickets: Number(row?.open_tickets ?? 0),
    needsIt: Number(row?.needs_it ?? 0),
    needsEmployee: Number(row?.needs_employee ?? 0),
    urgent: Number(row?.urgent ?? 0),
    unread: Number(row?.unread ?? 0),
    activeRemoteSessions: Number(row?.active_remote_sessions ?? 0),
    unlinkedTickets: Number(row?.unlinked_tickets ?? 0),
    unassignedTickets: Number(row?.unassigned_tickets ?? 0),
    slaAtRisk: Number(row?.sla_at_risk ?? 0),
    slaBreached: Number(row?.sla_breached ?? 0),
  };
}

export async function getSupportQueuePage(
  scope: EntityScope,
  options: { filter?: SupportQueueFilter; query?: string; cursor?: string; limit?: number } = {},
): Promise<SupportQueuePage> {
  const sql = getPostgresClient();
  const filter = options.filter ?? "all";
  const query = options.query?.trim().slice(0, 160) ?? "";
  const cursor = decodeSupportCursor<QueueCursor>(options.cursor);
  const limit = normalizeSupportLimit(options.limit, DEFAULT_QUEUE_LIMIT, MAX_QUEUE_LIMIT);
  return withRlsScope(sql, scope, async (tx) => {
    const priorityRank = priorityRankSql(tx);
    const stateRank = stateRankSql(tx);
    const filterClause = queueFilterSql(tx, filter);
    const searchClause = query
      ? tx`and (
          to_tsvector('simple', coalesce(t.id,'') || ' ' || coalesce(t.title,'') || ' ' || coalesce(t.category,'') || ' ' || coalesce(t.owner,'') || ' ' || coalesce(t.assigned_team,'') || ' ' || coalesce(a.display_name,'') || ' ' || coalesce(t.device_id,'') || ' ' || coalesce(t.agent_id,'') || ' ' || coalesce(t.endpoint_user_key,'')) @@ websearch_to_tsquery('simple', ${query})
          or u.display_name ilike ${`%${query}%`}
          or u.email ilike ${`%${query}%`}
        )`
      : tx``;
    const cursorClause = cursor
      ? tx`and (
          ${priorityRank} > ${cursor.priorityRank}
          or (${priorityRank} = ${cursor.priorityRank} and ${stateRank} > ${cursor.stateRank})
          or (${priorityRank} = ${cursor.priorityRank} and ${stateRank} = ${cursor.stateRank} and t.updated_at < ${cursor.updatedAt})
          or (${priorityRank} = ${cursor.priorityRank} and ${stateRank} = ${cursor.stateRank} and t.updated_at = ${cursor.updatedAt} and t.id < ${cursor.id})
        )`
      : tx``;

    const [rows, summary] = await Promise.all([
      tx<TicketRow[]>`
        select
          t.*,
          u.display_name as identity_name,
          u.email as identity_email,
          u.source as identity_source,
          a.display_name as assignee_name,
          exists (
            select 1 from remote_support_sessions rs
            where rs.ticket_id=t.id and rs.state in ('requested','waiting_for_consent','active','paused')
          ) as has_active_remote,
          ${priorityRank}::int as priority_rank,
          ${stateRank}::int as state_rank
        from support_tickets t
        left join iam_users u on u.id=t.iam_user_id
        left join iam_users a on a.id=t.assignee_iam_user_id
        where true
          ${filterClause}
          ${searchClause}
          ${cursorClause}
        order by ${priorityRank} asc, ${stateRank} asc, t.updated_at desc, t.id desc
        limit ${limit + 1}
      `,
      supportSummary(tx),
    ]);

    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const last = pageRows.at(-1);
    const items: SupportQueueItem[] = pageRows.map((row) => ({
      ticket: supportTicketFromRow(row),
      identity: supportIdentityFromRow(row),
      hasActiveRemoteSession: Boolean(row.has_active_remote),
    }));
    return {
      items,
      summary,
      pageInfo: {
        limit,
        hasMore,
        nextCursor:
          hasMore && last
            ? encodeSupportCursor({
                priorityRank: Number(last.priority_rank ?? 3),
                stateRank: Number(last.state_rank ?? 7),
                updatedAt: supportIso(last.updated_at)!,
                id: last.id,
              })
            : undefined,
      },
      observedAt: new Date().toISOString(),
    };
  });
}

async function getConversationPage(
  tx: Sql,
  ticketId: string,
  cursorValue?: string,
  limitValue?: number,
): Promise<SupportConversationPage> {
  const cursor = decodeSupportCursor<MessageCursor>(cursorValue);
  const limit = normalizeSupportLimit(limitValue, DEFAULT_MESSAGE_LIMIT, MAX_MESSAGE_LIMIT);
  const cursorClause = cursor
    ? tx`and (created_at < ${cursor.createdAt} or (created_at = ${cursor.createdAt} and id < ${cursor.id}))`
    : tx``;
  const rows = await tx<MessageRow[]>`
    select * from support_messages
    where ticket_id=${ticketId}
      ${cursorClause}
    order by created_at desc, id desc
    limit ${limit + 1}
  `;
  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;
  const oldest = pageRows.at(-1);
  return {
    messages: pageRows.map(supportMessageFromRow).reverse(),
    pageInfo: {
      limit,
      hasMore,
      nextCursor:
        hasMore && oldest
          ? encodeSupportCursor({ createdAt: supportIso(oldest.created_at)!, id: oldest.id })
          : undefined,
    },
  };
}

export async function getSupportTicketDetail(
  scope: EntityScope,
  ticketId: string,
  options: { messageCursor?: string; messageLimit?: number } = {},
): Promise<SupportTicketDetail | null> {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const ticketRows = await tx<TicketRow[]>`
      select t.*, u.display_name as identity_name, u.email as identity_email, u.source as identity_source,
             a.display_name as assignee_name
      from support_tickets t
      left join iam_users u on u.id=t.iam_user_id
      left join iam_users a on a.id=t.assignee_iam_user_id
      where t.id=${ticketId}
      limit 1
    `;
    const row = ticketRows[0];
    if (!row) return null;
    const [conversation, sessionRows, collaboration] = await Promise.all([
      getConversationPage(tx, ticketId, options.messageCursor, options.messageLimit),
      tx<SessionRow[]>`
        select * from remote_support_sessions
        where ticket_id=${ticketId}
        order by updated_at desc
        limit 20
      `,
      getSupportTicketCollaboration(tx, ticketId),
    ]);
    return {
      ticket: supportTicketFromRow(row),
      identity: supportIdentityFromRow(row),
      conversation,
      sessions: sessionRows.map(supportSessionFromRow),
      internalNotes: collaboration.internalNotes,
      history: collaboration.history,
      assignees: collaboration.assignees,
      observedAt: new Date().toISOString(),
    };
  });
}

export async function getMostRecentSupportTicketIdForIamUser(scope: EntityScope, iamUserId: string) {
  if (!iamUserId) return undefined;
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<
      { id: string }[]
    >`select id from support_tickets where iam_user_id=${iamUserId} order by updated_at desc, id desc limit 1`;
    return rows[0]?.id;
  });
}

export async function getSupportForUser(
  scope: EntityScope,
  iamUserId: string,
  endpointKeys: string[],
  agentIds: string[],
) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const normalizedEndpointKeys = endpointKeys.filter(Boolean).slice(0, 200);
    const normalizedAgentIds = agentIds.filter(Boolean).slice(0, 200);
    const tickets = await tx<TicketRow[]>`
      select * from support_tickets
      where iam_user_id=${iamUserId}
         or (${normalizedEndpointKeys.length > 0} and endpoint_user_key in ${tx(normalizedEndpointKeys.length ? normalizedEndpointKeys : ["__none__"])})
         or (${normalizedAgentIds.length > 0} and agent_id in ${tx(normalizedAgentIds.length ? normalizedAgentIds : ["__none__"])})
      order by updated_at desc
      limit 250
    `;
    const ticketList = tickets.map(supportTicketFromRow);
    if (!ticketList.length) return { tickets: [], messages: [], sessions: [] };
    const ticketIds = ticketList.map((ticket) => ticket.id);
    const [messages, sessions] = await Promise.all([
      tx<
        MessageRow[]
      >`select * from support_messages where ticket_id in ${tx(ticketIds)} order by created_at desc limit 1000`,
      tx<
        SessionRow[]
      >`select * from remote_support_sessions where ticket_id in ${tx(ticketIds)} order by updated_at desc limit 100`,
    ]);
    return {
      tickets: ticketList,
      messages: messages.map(supportMessageFromRow).reverse(),
      sessions: sessions.map(supportSessionFromRow),
    };
  });
}

export async function getSupportSubjectSnapshot(
  scope: EntityScope,
  subjects: { iamUserIds: string[]; endpointKeys: string[]; agentIds: string[] },
) {
  const sql = getPostgresClient();
  const iamUserIds = [...new Set(subjects.iamUserIds.filter(Boolean))].slice(0, 500);
  const endpointKeys = [...new Set(subjects.endpointKeys.filter(Boolean))].slice(0, 1000);
  const agentIds = [...new Set(subjects.agentIds.filter(Boolean))].slice(0, 1000);
  return withRlsScope(sql, scope, async (tx) => {
    if (!iamUserIds.length && !endpointKeys.length && !agentIds.length) return { tickets: [], sessions: [] };
    const ticketRows = await tx<TicketRow[]>`
      select * from support_tickets
      where (${iamUserIds.length > 0} and iam_user_id in ${tx(iamUserIds.length ? iamUserIds : ["__none__"])})
         or (${endpointKeys.length > 0} and endpoint_user_key in ${tx(endpointKeys.length ? endpointKeys : ["__none__"])})
         or (${agentIds.length > 0} and agent_id in ${tx(agentIds.length ? agentIds : ["__none__"])})
      order by updated_at desc limit 2000
    `;
    if (!ticketRows.length) return { tickets: [], sessions: [] };
    const ticketIds = ticketRows.map((row) => row.id);
    const sessionRows = await tx<SessionRow[]>`
      select * from remote_support_sessions
      where ticket_id in ${tx(ticketIds)}
      order by updated_at desc limit 1000
    `;
    return { tickets: ticketRows.map(supportTicketFromRow), sessions: sessionRows.map(supportSessionFromRow) };
  });
}
