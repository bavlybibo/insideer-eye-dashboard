import type { RemoteSupportSession, SupportMessage, SupportTicket } from "@/types/support";

export function relativeTime(value: string) {
  const milliseconds = Date.now() - new Date(value).getTime();
  if (!Number.isFinite(milliseconds)) return "unknown";
  const minutes = Math.max(0, Math.floor(milliseconds / 60_000));
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 1_440) return `${Math.floor(minutes / 60)}h`;
  return `${Math.floor(minutes / 1_440)}d`;
}

export function stateTone(state: SupportTicket["state"]) {
  if (state === "waiting_on_it" || state === "open") return "warning" as const;
  if (state === "waiting_on_employee") return "info" as const;
  if (state === "resolved" || state === "closed") return "success" as const;
  return "neutral" as const;
}

export function priorityTone(priority: SupportTicket["priority"]) {
  if (priority === "urgent" || priority === "high") return "danger" as const;
  if (priority === "normal") return "info" as const;
  return "neutral" as const;
}

export function receiptLabel(message: SupportMessage) {
  return message.deliveryState.charAt(0).toUpperCase() + message.deliveryState.slice(1);
}

export function sessionTone(session?: RemoteSupportSession) {
  if (!session) return "neutral" as const;
  if (session.state === "active") return "success" as const;
  if (session.state === "waiting_for_consent" || session.state === "paused") return "warning" as const;
  if (session.state === "failed" || session.state === "declined") return "danger" as const;
  return "neutral" as const;
}

export function timeUntil(value: string) {
  const milliseconds = new Date(value).getTime() - Date.now();
  if (!Number.isFinite(milliseconds)) return "unknown";
  if (milliseconds <= 0) return "expired";
  const minutes = Math.ceil(milliseconds / 60_000);
  if (minutes < 60) return `in ${minutes}m`;
  if (minutes < 1440) return `in ${Math.ceil(minutes / 60)}h`;
  return `in ${Math.ceil(minutes / 1440)}d`;
}
