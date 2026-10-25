import "server-only";

import { withSupportTicketTransaction } from "@/repositories/support/support-ticket.repository";
import { auditAgentControlPlaneEvent } from "@/services/agent-control-plane/audit";
import { applySupportSlaTransition, supportTeamLabel } from "@/services/support-ticket-lifecycle";
import type { SupportLifecycleActionInput, SupportTeam, SupportTicket, SupportTicketHistoryEntry, SupportTicketState } from "@/types/support";
import type { EntityScope } from "@/types/tenancy";
import type { SessionUser } from "@/types/user";

export async function assignSupportTicket(
  scope: EntityScope,
  actor: SessionUser,
  ticketId: string,
  input: { assignedTeam: SupportTeam; assigneeIamUserId?: string },
  correlationId: string,
) {
  const ticket = await withSupportTicketTransaction(scope, ticketId, async (repository) => {
    const current = repository.ticket;
    if (["resolved", "closed"].includes(current.state)) throw new Error("Reopen the request before changing assignment.");
    const assignee = await repository.resolveAssignee(input.assigneeIamUserId);
    const now = new Date().toISOString();
    const base = applySupportSlaTransition(current, assignee ? "assigned" : "triaged", now);
    const next: SupportTicket = {
      ...base,
      assignedTeam: input.assignedTeam,
      assigneeIamUserId: assignee?.id,
      assigneeName: assignee?.name,
      owner: assignee?.name ?? supportTeamLabel(input.assignedTeam),
    };
    await repository.persist(next);
    await repository.appendHistory(
      next, actor,
      current.assigneeIamUserId || current.assignedTeam !== input.assignedTeam ? "reassigned" : "assigned",
      assignee ? `Assigned to ${assignee.name} in ${supportTeamLabel(input.assignedTeam)}.` : `Assigned to ${supportTeamLabel(input.assignedTeam)} queue.`,
      { fromState: current.state, toState: next.state, fromTeam: current.assignedTeam, toTeam: next.assignedTeam, assigneeIamUserId: assignee?.id },
    );
    await repository.bumpAgentRevision(next.agentId);
    return next;
  });
  await auditAgentControlPlaneEvent({ ...scope, type: "support.ticket.assignment", actorId: actor.id, actorType: "user", targetId: ticket.id, correlationId, outcome: "success", details: { assignedTeam: ticket.assignedTeam, assigneeIamUserId: ticket.assigneeIamUserId ?? null } });
  return ticket;
}

export async function addSupportInternalNote(
  scope: EntityScope,
  actor: SessionUser,
  ticketId: string,
  body: string,
  correlationId: string,
) {
  const note = await withSupportTicketTransaction(scope, ticketId, async (repository) => {
    const ticket = repository.ticket;
    const createdAt = new Date().toISOString();
    const noteId = await repository.insertInternalNote({ actorId: actor.id, actorName: actor.name, body, createdAt });
    await repository.appendHistory(ticket, actor, "note_added", "Internal technician note added. Content is intentionally excluded from audit and Agent sync.");
    return { ...scope, id: noteId, ticketId: ticket.id, authorIamUserId: actor.id, authorName: actor.name, body, createdAt };
  });
  await auditAgentControlPlaneEvent({ ...scope, type: "support.ticket.internal_note", actorId: actor.id, actorType: "user", targetId: ticketId, correlationId, outcome: "success", details: { noteContentLogged: false } });
  return note;
}

function targetState(action: SupportLifecycleActionInput["action"]): SupportTicketState {
  if (action === "triage") return "triaged";
  if (action === "start_progress") return "in_progress";
  if (action === "wait_employee") return "waiting_on_employee";
  if (action === "wait_it" || action === "reopen" || action === "escalate") return "waiting_on_it";
  if (action === "resolve") return "resolved";
  return "closed";
}

export async function transitionSupportTicket(
  scope: EntityScope,
  actor: SessionUser,
  ticketId: string,
  input: SupportLifecycleActionInput,
  correlationId: string,
) {
  const result = await withSupportTicketTransaction(scope, ticketId, async (repository) => {
    const current = repository.ticket;
    const nextState = targetState(input.action);
    if (input.action === "reopen" && !["resolved", "closed"].includes(current.state)) throw new Error("Only resolved or closed requests can be reopened.");
    if (["resolve", "close"].includes(input.action)) {
      if (await repository.hasActiveRemoteSession()) throw new Error("End the attended remote session before resolving or closing this request.");
    }
    if (input.action === "close" && current.state !== "resolved") throw new Error("Resolve the support request before closing it.");

    const now = new Date().toISOString();
    let next = applySupportSlaTransition(current, nextState, now);
    let action: SupportTicketHistoryEntry["action"] = "state_changed";
    let summary = `State changed from ${current.state} to ${nextState}.`;
    if (input.action === "resolve") {
      action = "resolved";
      next = { ...next, resolvedAt: now, resolutionCode: input.resolutionCode, resolutionSummary: input.resolutionSummary, requiresEmployeeAction: false };
      summary = `Resolved as ${input.resolutionCode.replaceAll("_", " ")}.`;
    } else if (input.action === "reopen") {
      action = "reopened";
      next = { ...next, resolvedAt: undefined, closedAt: undefined, resolutionCode: undefined, resolutionSummary: undefined, reopenCount: current.reopenCount + 1, reopenedAt: now };
      summary = `Reopened: ${input.reason}`;
    } else if (input.action === "escalate") {
      action = "escalated";
      next = { ...next, assignedTeam: input.targetTeam, owner: supportTeamLabel(input.targetTeam), assigneeIamUserId: undefined, assigneeName: undefined, escalatedAt: now, escalationReason: input.reason, priority: current.priority === "urgent" ? "urgent" : "high" };
      summary = `Escalated to ${supportTeamLabel(input.targetTeam)}: ${input.reason}`;
    } else if (input.action === "close") {
      action = "closed";
      next = { ...next, closedAt: now, requiresEmployeeAction: false, unreadMessages: 0 };
      summary = "Resolved support request closed.";
    } else if (input.action === "triage") action = "triaged";

    await repository.persist(next);
    await repository.appendHistory(next, actor, action, summary, { fromState: current.state, toState: next.state, fromTeam: current.assignedTeam, toTeam: next.assignedTeam, assigneeIamUserId: next.assigneeIamUserId });
    await repository.bumpAgentRevision(next.agentId);
    return next;
  });
  await auditAgentControlPlaneEvent({ ...scope, type: `support.ticket.${input.action}`, actorId: actor.id, actorType: "user", targetId: ticketId, correlationId, outcome: "success", details: { state: result.state, assignedTeam: result.assignedTeam, resolutionCode: result.resolutionCode ?? null } });
  return result;
}
