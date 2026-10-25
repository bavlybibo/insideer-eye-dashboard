import type { AgentSupportMessageView, AgentSupportTicketView, SupportMessage, SupportTicket } from "@/types/support";

/**
 * Employee-safe support projection for the external Windows Agent.
 * Never add IAM identifiers, internal notes, or technician-only escalation text here.
 */
export function supportTicketForAgent(ticket: SupportTicket): AgentSupportTicketView {
  return {
    contractVersion: "employee-support-r7-v2",
    id: ticket.id, category: ticket.category, title: ticket.title, state: ticket.state, priority: ticket.priority, owner: ticket.owner,
    assignedTeam: ticket.assignedTeam, assigneeName: ticket.assigneeName, firstResponseDueAt: ticket.firstResponseDueAt,
    resolutionDueAt: ticket.resolutionDueAt, firstRespondedAt: ticket.firstRespondedAt, slaPausedAt: ticket.slaPausedAt,
    slaPausedSeconds: ticket.slaPausedSeconds, resolvedAt: ticket.resolvedAt, closedAt: ticket.closedAt, resolutionCode: ticket.resolutionCode,
    resolutionSummary: ticket.resolutionSummary, reopenCount: ticket.reopenCount, reopenedAt: ticket.reopenedAt, escalatedAt: ticket.escalatedAt,
    createdAt: ticket.createdAt, updatedAt: ticket.updatedAt, relatedEventId: ticket.relatedEventId, unreadMessages: ticket.unreadMessages,
    requiresEmployeeAction: ticket.requiresEmployeeAction, demo: ticket.demo,
  };
}

export function supportMessageForAgent(message: SupportMessage): AgentSupportMessageView {
  return {
    id: message.id, ticketId: message.ticketId, senderRole: message.senderRole, senderDisplayName: message.senderDisplayName,
    body: message.body, kind: message.kind, deliveryState: message.deliveryState, createdAt: message.createdAt, deliveredAt: message.deliveredAt,
    displayedAt: message.displayedAt, acknowledgedAt: message.acknowledgedAt, repliedAt: message.repliedAt,
    requiresAcknowledgement: message.requiresAcknowledgement, quickReplies: message.quickReplies, relatedEventId: message.relatedEventId,
  };
}
