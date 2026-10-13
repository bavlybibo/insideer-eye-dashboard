import type { SupportPriority, SupportSlaSnapshot, SupportTeam, SupportTicket, SupportTicketState } from "@/types/support";

const FIRST_RESPONSE_MS: Record<SupportPriority, number> = {
  urgent: 15 * 60_000,
  high: 30 * 60_000,
  normal: 4 * 60 * 60_000,
  low: 8 * 60 * 60_000,
};

const RESOLUTION_MS: Record<SupportPriority, number> = {
  urgent: 4 * 60 * 60_000,
  high: 8 * 60 * 60_000,
  normal: 2 * 24 * 60 * 60_000,
  low: 5 * 24 * 60 * 60_000,
};

export function defaultSupportTeam(category: string): SupportTeam {
  if (category.toLowerCase() === "security") return "security_operations";
  if (["device", "endpoint", "patch", "software"].includes(category.toLowerCase())) return "endpoint_operations";
  return "it_service_desk";
}

export function supportTeamLabel(team: SupportTeam) {
  if (team === "security_operations") return "Security Operations";
  if (team === "endpoint_operations") return "Endpoint Operations";
  return "IT Service Desk";
}

export function initialSupportSla(priority: SupportPriority, createdAt: string) {
  const created = new Date(createdAt).getTime();
  return {
    firstResponseDueAt: new Date(created + FIRST_RESPONSE_MS[priority]).toISOString(),
    resolutionDueAt: new Date(created + RESOLUTION_MS[priority]).toISOString(),
    slaPausedSeconds: 0,
    reopenCount: 0,
  };
}

export function isSupportSlaPausedState(state: SupportTicketState) {
  return state === "waiting_on_employee" || state === "resolved" || state === "closed";
}

export function applySupportSlaTransition(ticket: SupportTicket, nextState: SupportTicketState, nowIso: string): SupportTicket {
  const now = new Date(nowIso).getTime();
  const wasPaused = Boolean(ticket.slaPausedAt);
  const shouldPause = isSupportSlaPausedState(nextState);
  let firstResponseDueAt = ticket.firstResponseDueAt;
  let resolutionDueAt = ticket.resolutionDueAt;
  let slaPausedSeconds = ticket.slaPausedSeconds;
  let slaPausedAt = ticket.slaPausedAt;

  if (!wasPaused && shouldPause) slaPausedAt = nowIso;
  if (wasPaused && !shouldPause) {
    const pausedMs = Math.max(0, now - new Date(ticket.slaPausedAt!).getTime());
    slaPausedSeconds += Math.floor(pausedMs / 1000);
    if (!ticket.firstRespondedAt) firstResponseDueAt = new Date(new Date(firstResponseDueAt).getTime() + pausedMs).toISOString();
    resolutionDueAt = new Date(new Date(resolutionDueAt).getTime() + pausedMs).toISOString();
    slaPausedAt = undefined;
  }

  return { ...ticket, state: nextState, firstResponseDueAt, resolutionDueAt, slaPausedSeconds, slaPausedAt, updatedAt: nowIso };
}


export function reopenSupportForEmployeeReply(ticket: SupportTicket, nowIso: string): SupportTicket {
  const terminal = ticket.state === "resolved" || ticket.state === "closed";
  const next = applySupportSlaTransition(ticket, "waiting_on_it", nowIso);
  return terminal ? {
    ...next,
    resolvedAt: undefined,
    closedAt: undefined,
    resolutionCode: undefined,
    resolutionSummary: undefined,
    reopenCount: ticket.reopenCount + 1,
    reopenedAt: nowIso,
  } : next;
}

export function markSupportFirstResponse(ticket: SupportTicket, nowIso: string) {
  return ticket.firstRespondedAt ? ticket : { ...ticket, firstRespondedAt: nowIso };
}

function deadlineState(dueAt: string, completeAt: string | undefined, paused: boolean, now: number) {
  if (completeAt) return new Date(completeAt).getTime() <= new Date(dueAt).getTime() ? "met" as const : "breached" as const;
  if (paused) return "paused" as const;
  const remaining = new Date(dueAt).getTime() - now;
  if (remaining < 0) return "breached" as const;
  if (remaining <= 60 * 60_000) return "at_risk" as const;
  return "ok" as const;
}

export function supportSlaSnapshot(ticket: SupportTicket, observedAt = new Date().toISOString()): SupportSlaSnapshot {
  const now = new Date(observedAt).getTime();
  const paused = Boolean(ticket.slaPausedAt);
  return {
    firstResponse: deadlineState(ticket.firstResponseDueAt, ticket.firstRespondedAt, paused && !ticket.firstRespondedAt, now),
    resolution: deadlineState(ticket.resolutionDueAt, ticket.resolvedAt ?? ticket.closedAt, paused, now),
    firstResponseRemainingMs: ticket.firstRespondedAt ? undefined : new Date(ticket.firstResponseDueAt).getTime() - now,
    resolutionRemainingMs: ticket.resolvedAt || ticket.closedAt ? undefined : new Date(ticket.resolutionDueAt).getTime() - now,
  };
}
