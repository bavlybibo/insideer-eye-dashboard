import "server-only";

import { randomUUID } from "node:crypto";
import type { Sql } from "postgres";

import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import { auditAgentControlPlaneEvent } from "@/services/agent-control-plane/audit";
import { supportMessageForAgent, supportTicketForAgent } from "@/services/agent-support-contract.service";
import { supportTicketFromRow, type TicketRow } from "@/services/support-query.shared";
import { appendSupportTicketHistory } from "@/services/support-ticket-history.service";
import {
  applySupportSlaTransition,
  defaultSupportTeam,
  initialSupportSla,
  markSupportFirstResponse,
  reopenSupportForEmployeeReply,
  supportTeamLabel,
} from "@/services/support-ticket-lifecycle";
import type { AgentIdentity } from "@/types/agent-control-plane";
import type {
  SupportDeliveryState,
  SupportMessage,
  SupportMessageKind,
  SupportMessageRole,
  SupportTicket,
} from "@/types/support";
import type { EntityScope } from "@/types/tenancy";
import type { SessionUser } from "@/types/user";

function id(prefix: string) {
  return `${prefix}_${randomUUID().replaceAll("-", "")}`;
}

function initials(name: string) {
  return (
    name
      .split(/\s+/u)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "IT"
  );
}

const receiptRank: Record<SupportDeliveryState, number> = {
  queued: 0,
  sent: 1,
  delivered: 2,
  displayed: 3,
  acknowledged: 4,
  replied: 5,
};

async function bumpRevision(tx: Sql, scope: EntityScope, agentId: string) {
  const rows = await tx<{ revision: number }[]>`
    insert into agent_support_revisions (tenant_id, organization_id, environment_id, agent_id, revision, updated_at)
    values (${scope.tenantId}, ${scope.organizationId}, ${scope.environmentId}, ${agentId}, 1, now())
    on conflict (tenant_id, agent_id) do update set revision=agent_support_revisions.revision+1, updated_at=now()
    returning revision
  `;
  return Number(rows[0]?.revision ?? 1);
}

async function resolveEndpointIdentity(tx: Sql, identity: AgentIdentity) {
  const rows = await tx<{ endpoint_user_key: string | null }[]>`
    select nullif(record->>'userId','') as endpoint_user_key
    from telemetry_events
    where tenant_id=${identity.tenantId}
      and organization_id=${identity.organizationId}
      and environment_id=${identity.environmentId}
      and record->>'deviceId'=${identity.deviceId}
      and nullif(record->>'userId','') is not null
    order by occurred_at desc
    limit 1
  `;
  const endpointUserKey = rows[0]?.endpoint_user_key ?? undefined;
  if (!endpointUserKey) return { endpointUserKey: undefined, iamUserId: undefined };
  const links = await tx<{ iam_user_id: string | null }[]>`
    select iam_user_id from endpoint_identity_links
    where tenant_id=${identity.tenantId}
      and organization_id=${identity.organizationId}
      and environment_id=${identity.environmentId}
      and endpoint_user_key=${endpointUserKey}
      and device_id=${identity.deviceId}
      and state='linked'
    limit 1
  `;
  return { endpointUserKey, iamUserId: links[0]?.iam_user_id ?? undefined };
}

function ticketFrom(row: TicketRow) {
  return supportTicketFromRow(row);
}
function messageFrom(row: { record: unknown }) {
  return row.record as SupportMessage;
}
export async function createEmployeeSupportTicket(
  identity: AgentIdentity,
  input: { category: string; title: string; initialMessage: string; createdAt: string },
  correlationId: string,
) {
  const sql = getPostgresClient();
  const result = await withRlsScope(sql, identity, async (tx) => {
    const resolved = await resolveEndpointIdentity(tx, identity);
    const priority = input.category === "security" ? ("high" as const) : ("normal" as const);
    const assignedTeam = defaultSupportTeam(input.category);
    const sla = initialSupportSla(priority, input.createdAt);
    const ticket: SupportTicket = {
      ...identity,
      id: `SUP-${Date.now().toString().slice(-7)}-${Math.floor(Math.random() * 90 + 10)}`,
      agentId: identity.agentId,
      deviceId: identity.deviceId,
      endpointUserKey: resolved.endpointUserKey,
      iamUserId: resolved.iamUserId,
      category: input.category,
      title: input.title,
      state: "waiting_on_it",
      priority,
      owner: supportTeamLabel(assignedTeam),
      assignedTeam,
      ...sla,
      createdAt: input.createdAt,
      updatedAt: input.createdAt,
      unreadMessages: 0,
      requiresEmployeeAction: false,
      demo: false,
    };
    const message: SupportMessage = {
      ...identity,
      id: id("MSG"),
      ticketId: ticket.id,
      agentId: identity.agentId,
      senderRole: "employee",
      senderDisplayName: resolved.endpointUserKey ?? "Employee",
      body: input.initialMessage,
      kind: "chat",
      deliveryState: "delivered",
      createdAt: input.createdAt,
      deliveredAt: input.createdAt,
      requiresAcknowledgement: false,
      quickReplies: [],
    };
    await tx`
      insert into support_tickets (
        id,tenant_id,organization_id,environment_id,agent_id,device_id,endpoint_user_key,iam_user_id,category,title,state,priority,owner,
        assigned_team,first_response_due_at,resolution_due_at,sla_paused_seconds,reopen_count,unread_messages,requires_employee_action,record,created_at,updated_at
      ) values (
        ${ticket.id},${ticket.tenantId},${ticket.organizationId},${ticket.environmentId},${ticket.agentId},${ticket.deviceId},${ticket.endpointUserKey ?? null},${ticket.iamUserId ?? null},
        ${ticket.category},${ticket.title},${ticket.state},${ticket.priority},${ticket.owner},${ticket.assignedTeam},${ticket.firstResponseDueAt},${ticket.resolutionDueAt},0,0,0,false,
        ${tx.json(ticket)},${ticket.createdAt},${ticket.updatedAt}
      )
    `;
    await tx`
      insert into support_ticket_history (id,tenant_id,organization_id,environment_id,ticket_id,action,actor_name,summary,to_state,to_team,created_at)
      values (${id("SPH")},${ticket.tenantId},${ticket.organizationId},${ticket.environmentId},${ticket.id},'created','Employee','Support request created by the employee.',${ticket.state},${ticket.assignedTeam},${ticket.createdAt})
    `;
    await tx`
      insert into support_messages (id,tenant_id,organization_id,environment_id,ticket_id,agent_id,sender_role,sender_display_name,body,kind,delivery_state,requires_acknowledgement,quick_replies,delivered_at,record,created_at)
      values (${message.id},${message.tenantId},${message.organizationId},${message.environmentId},${message.ticketId},${message.agentId},${message.senderRole},${message.senderDisplayName},${message.body},${message.kind},${message.deliveryState},false,${tx.json([])},${message.deliveredAt ?? null},${tx.json(message)},${message.createdAt})
    `;
    await bumpRevision(tx, identity, identity.agentId);
    return { ticket, message };
  });
  await auditAgentControlPlaneEvent({
    ...identity,
    type: "support.ticket.created",
    actorId: identity.agentId,
    actorType: "collector",
    targetId: result.ticket.id,
    correlationId,
    outcome: "success",
    details: { category: result.ticket.category, messageContentLogged: false },
  });
  return supportTicketForAgent(result.ticket);
}

export async function createEmployeeSupportMessage(
  identity: AgentIdentity,
  input: { ticketId: string; body: string; createdAt: string },
  correlationId: string,
) {
  const sql = getPostgresClient();
  const message = await withRlsScope(sql, identity, async (tx) => {
    const rows = await tx<
      TicketRow[]
    >`select * from support_tickets where tenant_id=${identity.tenantId} and id=${input.ticketId} and agent_id=${identity.agentId} limit 1 for update`;
    const ticket = rows[0] ? ticketFrom(rows[0]) : null;
    if (!ticket) throw new Error("Support ticket was not found for this Agent.");
    const next: SupportMessage = {
      ...identity,
      id: id("MSG"),
      ticketId: ticket.id,
      agentId: identity.agentId,
      senderRole: "employee",
      senderDisplayName: ticket.endpointUserKey ?? "Employee",
      body: input.body,
      kind: "chat",
      deliveryState: "delivered",
      createdAt: input.createdAt,
      deliveredAt: input.createdAt,
      requiresAcknowledgement: false,
      quickReplies: [],
      relatedEventId: ticket.relatedEventId,
    };
    await tx`
      insert into support_messages (id,tenant_id,organization_id,environment_id,ticket_id,agent_id,sender_role,sender_display_name,body,kind,delivery_state,requires_acknowledgement,quick_replies,related_event_id,delivered_at,record,created_at)
      values (${next.id},${next.tenantId},${next.organizationId},${next.environmentId},${next.ticketId},${next.agentId},${next.senderRole},${next.senderDisplayName},${next.body},${next.kind},${next.deliveryState},false,${tx.json([])},${next.relatedEventId ?? null},${next.deliveredAt ?? null},${tx.json(next)},${next.createdAt})
    `;
    const updated: SupportTicket = {
      ...reopenSupportForEmployeeReply(ticket, input.createdAt),
      unreadMessages: 0,
      requiresEmployeeAction: false,
    };
    await tx`update support_tickets set state=${updated.state}, resolution_due_at=${updated.resolutionDueAt}, sla_paused_at=${updated.slaPausedAt ?? null}, sla_paused_seconds=${updated.slaPausedSeconds}, resolved_at=${updated.resolvedAt ?? null}, closed_at=${updated.closedAt ?? null}, resolution_code=${updated.resolutionCode ?? null}, resolution_summary=${updated.resolutionSummary ?? null}, reopen_count=${updated.reopenCount}, reopened_at=${updated.reopenedAt ?? null}, unread_messages=0, requires_employee_action=false, updated_at=${updated.updatedAt}, record=${tx.json(updated)} where id=${ticket.id}`;
    if (["resolved", "closed"].includes(ticket.state)) {
      await appendSupportTicketHistory(
        tx,
        identity,
        updated,
        { name: updated.endpointUserKey ?? "Employee" },
        "reopened",
        "Employee reply reopened the support request.",
        { fromState: ticket.state, toState: updated.state },
      );
    } else if (ticket.slaPausedAt && !updated.slaPausedAt) {
      await appendSupportTicketHistory(
        tx,
        identity,
        updated,
        { name: updated.endpointUserKey ?? "Employee" },
        "sla_resumed",
        "Employee reply resumed the resolution SLA.",
        { fromState: ticket.state, toState: updated.state },
      );
    }
    await bumpRevision(tx, identity, identity.agentId);
    return next;
  });
  await auditAgentControlPlaneEvent({
    ...identity,
    type: "support.message.employee",
    actorId: identity.agentId,
    actorType: "collector",
    targetId: message.id,
    correlationId,
    outcome: "success",
    details: { ticketId: message.ticketId, messageContentLogged: false },
  });
  return supportMessageForAgent(message);
}

function receiptTimes(message: SupportMessage, state: SupportDeliveryState, observedAt: string) {
  return {
    deliveredAt: receiptRank[state] >= 2 ? (message.deliveredAt ?? observedAt) : message.deliveredAt,
    displayedAt: receiptRank[state] >= 3 ? (message.displayedAt ?? observedAt) : message.displayedAt,
    acknowledgedAt: receiptRank[state] >= 4 ? (message.acknowledgedAt ?? observedAt) : message.acknowledgedAt,
    repliedAt: state === "replied" ? observedAt : message.repliedAt,
  };
}

export async function applyEmployeeSupportReceipt(
  identity: AgentIdentity,
  input: { messageId: string; state: SupportDeliveryState; observedAt: string; reply?: string },
  correlationId: string,
) {
  const sql = getPostgresClient();
  const updated = await withRlsScope(sql, identity, async (tx) => {
    const rows = await tx<
      { record: unknown }[]
    >`select record from support_messages where tenant_id=${identity.tenantId} and id=${input.messageId} and agent_id=${identity.agentId} limit 1`;
    const message = rows[0] ? messageFrom(rows[0]) : null;
    if (!message) throw new Error("Support message was not found for this Agent.");
    const effective =
      receiptRank[input.state] >= receiptRank[message.deliveryState] ? input.state : message.deliveryState;
    const next: SupportMessage = {
      ...message,
      deliveryState: effective,
      ...receiptTimes(message, effective, input.observedAt),
    };
    await tx`
      update support_messages set delivery_state=${next.deliveryState}, delivered_at=${next.deliveredAt ?? null}, displayed_at=${next.displayedAt ?? null}, acknowledged_at=${next.acknowledgedAt ?? null}, replied_at=${next.repliedAt ?? null}, record=${tx.json(next)}
      where id=${message.id}
    `;
    const receipt = {
      ...identity,
      id: id("receipt"),
      messageId: message.id,
      agentId: identity.agentId,
      state: input.state,
      observedAt: input.observedAt,
      actor: "employee",
      replyRecorded: Boolean(input.reply?.trim()),
    };
    await tx`
      insert into support_message_receipts (id,tenant_id,organization_id,environment_id,message_id,agent_id,state,actor,reply_recorded,record,observed_at)
      values (${receipt.id},${receipt.tenantId},${receipt.organizationId},${receipt.environmentId},${receipt.messageId},${receipt.agentId},${receipt.state},${receipt.actor},${receipt.replyRecorded},${tx.json(receipt)},${receipt.observedAt})
      on conflict (message_id,state) do nothing
    `;
    const ticketRows = await tx<
      TicketRow[]
    >`select * from support_tickets where id=${message.ticketId} limit 1 for update`;
    if (ticketRows[0]) {
      const ticket = ticketFrom(ticketRows[0]);
      const clearAction = receiptRank[effective] >= receiptRank.acknowledged;
      const nextTicket: SupportTicket = {
        ...ticket,
        unreadMessages:
          receiptRank[effective] >= receiptRank.displayed
            ? Math.max(0, ticket.unreadMessages - 1)
            : ticket.unreadMessages,
        requiresEmployeeAction: clearAction ? false : ticket.requiresEmployeeAction,
        updatedAt: input.observedAt,
      };
      await tx`update support_tickets set unread_messages=${nextTicket.unreadMessages}, requires_employee_action=${nextTicket.requiresEmployeeAction}, updated_at=${nextTicket.updatedAt}, record=${tx.json(nextTicket)} where id=${ticket.id}`;
    }
    if (input.state === "replied" && input.reply?.trim()) {
      const reply: SupportMessage = {
        ...identity,
        id: id("MSG"),
        ticketId: message.ticketId,
        agentId: identity.agentId,
        senderRole: "employee",
        senderDisplayName: "Employee",
        body: input.reply.trim(),
        kind: "chat",
        deliveryState: "delivered",
        createdAt: input.observedAt,
        deliveredAt: input.observedAt,
        requiresAcknowledgement: false,
        quickReplies: [],
        relatedEventId: message.relatedEventId,
      };
      await tx`
        insert into support_messages (id,tenant_id,organization_id,environment_id,ticket_id,agent_id,sender_role,sender_display_name,body,kind,delivery_state,requires_acknowledgement,quick_replies,related_event_id,delivered_at,record,created_at)
        values (${reply.id},${reply.tenantId},${reply.organizationId},${reply.environmentId},${reply.ticketId},${reply.agentId},${reply.senderRole},${reply.senderDisplayName},${reply.body},${reply.kind},${reply.deliveryState},false,${tx.json([])},${reply.relatedEventId ?? null},${reply.deliveredAt ?? null},${tx.json(reply)},${reply.createdAt})
      `;
      const tr = await tx<TicketRow[]>`select * from support_tickets where id=${message.ticketId} limit 1 for update`;
      if (tr[0]) {
        const ticket = ticketFrom(tr[0]);
        const nextTicket: SupportTicket = {
          ...reopenSupportForEmployeeReply(ticket, input.observedAt),
          requiresEmployeeAction: false,
          unreadMessages: 0,
        };
        await tx`update support_tickets set state=${nextTicket.state},resolution_due_at=${nextTicket.resolutionDueAt},sla_paused_at=${nextTicket.slaPausedAt ?? null},sla_paused_seconds=${nextTicket.slaPausedSeconds},resolved_at=${nextTicket.resolvedAt ?? null},closed_at=${nextTicket.closedAt ?? null},resolution_code=${nextTicket.resolutionCode ?? null},resolution_summary=${nextTicket.resolutionSummary ?? null},reopen_count=${nextTicket.reopenCount},reopened_at=${nextTicket.reopenedAt ?? null},requires_employee_action=false,unread_messages=0,updated_at=${nextTicket.updatedAt},record=${tx.json(nextTicket)} where id=${ticket.id}`;
        const historyAction = ["resolved", "closed"].includes(ticket.state)
          ? "reopened"
          : ticket.slaPausedAt && !nextTicket.slaPausedAt
            ? "sla_resumed"
            : "state_changed";
        await appendSupportTicketHistory(
          tx,
          identity,
          nextTicket,
          { name: nextTicket.endpointUserKey ?? "Employee" },
          historyAction,
          historyAction === "reopened"
            ? "Employee reply reopened the support request."
            : historyAction === "sla_resumed"
              ? "Employee reply resumed the resolution SLA."
              : "Employee reply returned the request to IT.",
          { fromState: ticket.state, toState: nextTicket.state },
        );
      }
    }
    await bumpRevision(tx, identity, identity.agentId);
    return next;
  });
  await auditAgentControlPlaneEvent({
    ...identity,
    type: `support.receipt.${input.state}`,
    actorId: identity.agentId,
    actorType: "collector",
    targetId: input.messageId,
    correlationId,
    outcome: "success",
    details: { replyRecorded: Boolean(input.reply?.trim()), messageContentLogged: false },
  });
  return supportMessageForAgent(updated);
}

export async function closeEmployeeSupportTicket(identity: AgentIdentity, ticketId: string, correlationId: string) {
  const sql = getPostgresClient();
  const ticket = await withRlsScope(sql, identity, async (tx) => {
    const rows = await tx<TicketRow[]>`
      select * from support_tickets
      where tenant_id=${identity.tenantId} and id=${ticketId} and agent_id=${identity.agentId}
      limit 1 for update
    `;
    if (!rows[0]) throw new Error("Support ticket was not found for this Agent.");
    const current = ticketFrom(rows[0]);
    const activeSessions = await tx<{ id: string }[]>`
      select id from remote_support_sessions
      where ticket_id=${ticketId} and state in ('requested','waiting_for_consent','active','paused')
      limit 1
    `;
    if (activeSessions[0]) throw new Error("End the active attended support session before closing this request.");
    const now = new Date().toISOString();
    const resolvedAt = current.resolvedAt ?? now;
    const resolutionCode = current.resolutionCode ?? "resolved";
    const resolutionSummary = current.resolutionSummary ?? "Closed by the requesting employee.";
    const next: SupportTicket = {
      ...applySupportSlaTransition(current, "closed", now),
      resolvedAt,
      closedAt: now,
      resolutionCode,
      resolutionSummary,
      requiresEmployeeAction: false,
      unreadMessages: 0,
    };
    await tx`update support_tickets set state='closed',resolved_at=${resolvedAt},closed_at=${now},resolution_code=${resolutionCode},resolution_summary=${resolutionSummary},sla_paused_at=${next.slaPausedAt ?? null},sla_paused_seconds=${next.slaPausedSeconds},requires_employee_action=false,unread_messages=0,updated_at=${next.updatedAt},record=${tx.json(next)} where id=${ticketId}`;
    await appendSupportTicketHistory(
      tx,
      identity,
      next,
      { name: next.endpointUserKey ?? "Employee" },
      "closed",
      "Employee closed the support request.",
      { fromState: current.state, toState: next.state },
    );
    await bumpRevision(tx, identity, identity.agentId);
    return next;
  });
  await auditAgentControlPlaneEvent({
    ...identity,
    type: "support.ticket.closed.employee",
    actorId: identity.agentId,
    actorType: "collector",
    targetId: ticket.id,
    correlationId,
    outcome: "success",
    details: {},
  });
  return supportTicketForAgent(ticket);
}

export async function createOperatorSupportMessage(
  scope: EntityScope,
  actor: SessionUser,
  input: {
    ticketId: string;
    body: string;
    senderRole: "it_support" | "security_team";
    kind: SupportMessageKind;
    requiresAcknowledgement: boolean;
    quickReplies: string[];
    relatedEventId?: string;
  },
  correlationId: string,
) {
  const sql = getPostgresClient();
  const message = await withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<TicketRow[]>`select * from support_tickets where id=${input.ticketId} limit 1 for update`;
    if (!rows[0]) throw new Error("Support ticket was not found.");
    const ticket = ticketFrom(rows[0]);
    if (ticket.state === "closed" || ticket.state === "resolved")
      throw new Error("Reopen the support request before sending a new operator message.");
    const createdAt = new Date().toISOString();
    const next: SupportMessage = {
      ...scope,
      id: id("MSG"),
      ticketId: ticket.id,
      agentId: ticket.agentId,
      senderRole: input.senderRole,
      senderDisplayName: actor.name,
      body: input.body,
      kind: input.kind,
      deliveryState: "sent",
      createdAt,
      requiresAcknowledgement: input.requiresAcknowledgement,
      quickReplies: input.quickReplies.slice(0, 6),
      relatedEventId: input.relatedEventId ?? ticket.relatedEventId,
    };
    await tx`
      insert into support_messages (id,tenant_id,organization_id,environment_id,ticket_id,agent_id,sender_role,sender_display_name,body,kind,delivery_state,requires_acknowledgement,quick_replies,related_event_id,record,created_at)
      values (${next.id},${next.tenantId},${next.organizationId},${next.environmentId},${next.ticketId},${next.agentId},${next.senderRole},${next.senderDisplayName},${next.body},${next.kind},${next.deliveryState},${next.requiresAcknowledgement},${tx.json(next.quickReplies)},${next.relatedEventId ?? null},${tx.json(next)},${next.createdAt})
    `;
    const requiresAction = input.requiresAcknowledgement || input.kind === "security_prompt";
    const state = requiresAction ? ("waiting_on_employee" as const) : ("in_progress" as const);
    const updated: SupportTicket = {
      ...markSupportFirstResponse(applySupportSlaTransition(ticket, state, createdAt), createdAt),
      unreadMessages: ticket.unreadMessages + 1,
      requiresEmployeeAction: requiresAction,
    };
    await tx`update support_tickets set state=${updated.state},first_responded_at=${updated.firstRespondedAt ?? null},first_response_due_at=${updated.firstResponseDueAt},resolution_due_at=${updated.resolutionDueAt},sla_paused_at=${updated.slaPausedAt ?? null},sla_paused_seconds=${updated.slaPausedSeconds},unread_messages=${updated.unreadMessages},requires_employee_action=${updated.requiresEmployeeAction},updated_at=${updated.updatedAt},record=${tx.json(updated)} where id=${ticket.id}`;
    const historyAction = !ticket.slaPausedAt && updated.slaPausedAt ? "sla_paused" : "state_changed";
    const firstResponse = !ticket.firstRespondedAt && Boolean(updated.firstRespondedAt);
    await appendSupportTicketHistory(
      tx,
      scope,
      updated,
      { id: actor.id, name: actor.name },
      historyAction,
      firstResponse
        ? `First technician response recorded; request moved to ${updated.state.replaceAll("_", " ")}.`
        : historyAction === "sla_paused"
          ? "Resolution SLA paused while waiting on the employee."
          : `Request moved to ${updated.state.replaceAll("_", " ")}.`,
      { fromState: ticket.state, toState: updated.state },
    );
    await bumpRevision(tx, scope, ticket.agentId);
    return next;
  });
  await auditAgentControlPlaneEvent({
    ...scope,
    type: "support.message.operator",
    actorId: actor.id,
    actorType: "user",
    targetId: message.id,
    correlationId,
    outcome: "success",
    details: { ticketId: input.ticketId, senderRole: input.senderRole, kind: input.kind, messageContentLogged: false },
  });
  return message;
}
