import type {
  RemoteSupportSession,
  SupportIdentitySummary,
  SupportMessage,
  SupportTicket,
} from "@/types/support";

export const DEFAULT_QUEUE_LIMIT = 50;
export const MAX_QUEUE_LIMIT = 100;
export const DEFAULT_MESSAGE_LIMIT = 80;
export const MAX_MESSAGE_LIMIT = 200;

export type QueueCursor = {
  priorityRank: number;
  stateRank: number;
  updatedAt: string;
  id: string;
};

export type MessageCursor = {
  createdAt: string;
  id: string;
};

export function encodeSupportCursor(value: QueueCursor | MessageCursor) {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

export function decodeSupportCursor<T>(value?: string): T | undefined {
  if (!value) return undefined;
  try {
    const parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as T;
    return parsed && typeof parsed === "object" ? parsed : undefined;
  } catch {
    return undefined;
  }
}

export function normalizeSupportLimit(value: number | undefined, fallback: number, maximum: number) {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(1, Math.min(maximum, Math.floor(value ?? fallback)));
}

export function supportIso(value: string | Date | null | undefined) {
  if (!value) return undefined;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export type TicketRow = {
  id: string;
  tenant_id: string;
  organization_id: string;
  environment_id: string;
  agent_id: string;
  device_id: string;
  endpoint_user_key: string | null;
  iam_user_id: string | null;
  category: string;
  title: string;
  state: SupportTicket["state"];
  priority: SupportTicket["priority"];
  owner: string;
  assigned_team: SupportTicket["assignedTeam"];
  assignee_iam_user_id: string | null;
  first_response_due_at: string | Date;
  resolution_due_at: string | Date;
  first_responded_at: string | Date | null;
  resolved_at: string | Date | null;
  closed_at: string | Date | null;
  sla_paused_at: string | Date | null;
  sla_paused_seconds: number;
  resolution_code: SupportTicket["resolutionCode"] | null;
  resolution_summary: string | null;
  reopen_count: number;
  reopened_at: string | Date | null;
  escalated_at: string | Date | null;
  escalation_reason: string | null;
  related_event_id: string | null;
  unread_messages: number;
  requires_employee_action: boolean;
  created_at: string | Date;
  updated_at: string | Date;
  record: unknown;
  identity_name?: string | null;
  identity_email?: string | null;
  identity_source?: string | null;
  assignee_name?: string | null;
  has_active_remote?: boolean;
  priority_rank?: number;
  state_rank?: number;
};

export function supportTicketFromRow(row: TicketRow): SupportTicket {
  const stored = row.record && typeof row.record === "object"
    ? row.record as Partial<SupportTicket>
    : {};
  return {
    ...stored,
    tenantId: row.tenant_id,
    organizationId: row.organization_id,
    environmentId: row.environment_id,
    id: row.id,
    agentId: row.agent_id,
    deviceId: row.device_id,
    endpointUserKey: row.endpoint_user_key ?? undefined,
    iamUserId: row.iam_user_id ?? undefined,
    category: row.category,
    title: row.title,
    state: row.state,
    priority: row.priority,
    owner: row.owner,
    assignedTeam: row.assigned_team,
    assigneeIamUserId: row.assignee_iam_user_id ?? undefined,
    assigneeName: row.assignee_name ?? stored.assigneeName,
    firstResponseDueAt: supportIso(row.first_response_due_at)!,
    resolutionDueAt: supportIso(row.resolution_due_at)!,
    firstRespondedAt: supportIso(row.first_responded_at),
    resolvedAt: supportIso(row.resolved_at),
    closedAt: supportIso(row.closed_at),
    slaPausedAt: supportIso(row.sla_paused_at),
    slaPausedSeconds: Number(row.sla_paused_seconds ?? 0),
    resolutionCode: row.resolution_code ?? undefined,
    resolutionSummary: row.resolution_summary ?? undefined,
    reopenCount: Number(row.reopen_count ?? 0),
    reopenedAt: supportIso(row.reopened_at),
    escalatedAt: supportIso(row.escalated_at),
    escalationReason: row.escalation_reason ?? undefined,
    relatedEventId: row.related_event_id ?? undefined,
    unreadMessages: Number(row.unread_messages),
    requiresEmployeeAction: row.requires_employee_action,
    createdAt: supportIso(row.created_at)!,
    updatedAt: supportIso(row.updated_at)!,
  };
}

export function supportIdentityFromRow(row: TicketRow): SupportIdentitySummary | undefined {
  if (!row.iam_user_id) return undefined;
  return {
    id: row.iam_user_id,
    name: row.identity_name ?? row.endpoint_user_key ?? "Linked endpoint user",
    email: row.identity_email ?? "",
    authority: row.identity_source ? "iam" : "endpoint_only",
  };
}

export type MessageRow = {
  id: string;
  tenant_id: string;
  organization_id: string;
  environment_id: string;
  ticket_id: string;
  agent_id: string;
  sender_role: SupportMessage["senderRole"];
  sender_display_name: string;
  body: string;
  kind: SupportMessage["kind"];
  delivery_state: SupportMessage["deliveryState"];
  requires_acknowledgement: boolean;
  quick_replies: unknown;
  related_event_id: string | null;
  delivered_at: string | Date | null;
  displayed_at: string | Date | null;
  acknowledged_at: string | Date | null;
  replied_at: string | Date | null;
  record: unknown;
  created_at: string | Date;
};

export function supportMessageFromRow(row: MessageRow): SupportMessage {
  const stored = row.record && typeof row.record === "object"
    ? row.record as Partial<SupportMessage>
    : {};
  const quickReplies = Array.isArray(row.quick_replies)
    ? row.quick_replies.filter((item): item is string => typeof item === "string")
    : [];
  return {
    ...stored,
    tenantId: row.tenant_id,
    organizationId: row.organization_id,
    environmentId: row.environment_id,
    id: row.id,
    ticketId: row.ticket_id,
    agentId: row.agent_id,
    senderRole: row.sender_role,
    senderDisplayName: row.sender_display_name,
    body: row.body,
    kind: row.kind,
    deliveryState: row.delivery_state,
    requiresAcknowledgement: row.requires_acknowledgement,
    quickReplies,
    relatedEventId: row.related_event_id ?? undefined,
    deliveredAt: supportIso(row.delivered_at),
    displayedAt: supportIso(row.displayed_at),
    acknowledgedAt: supportIso(row.acknowledged_at),
    repliedAt: supportIso(row.replied_at),
    createdAt: supportIso(row.created_at)!,
  };
}

export type SessionRow = {
  id: string;
  tenant_id: string;
  organization_id: string;
  environment_id: string;
  ticket_id: string;
  agent_id: string;
  device_id: string;
  endpoint_user_key: string | null;
  iam_user_id: string | null;
  state: RemoteSupportSession["state"];
  access_level: RemoteSupportSession["accessLevel"];
  technician: unknown;
  reason: string;
  pending_request: unknown;
  consented_at: string | Date | null;
  started_at: string | Date | null;
  paused_at: string | Date | null;
  ended_at: string | Date | null;
  elevation_expires_at: string | Date | null;
  employee_can_pause: boolean;
  employee_can_end: boolean;
  visible_session_banner: boolean;
  clipboard_sharing_enabled: boolean;
  file_transfer_enabled: boolean;
  provider: string;
  provider_state: string;
  record: unknown;
  created_at: string | Date;
};

export function supportSessionFromRow(row: SessionRow): RemoteSupportSession {
  const stored = row.record && typeof row.record === "object"
    ? row.record as Partial<RemoteSupportSession>
    : {};
  return {
    ...stored,
    tenantId: row.tenant_id,
    organizationId: row.organization_id,
    environmentId: row.environment_id,
    id: row.id,
    ticketId: row.ticket_id,
    agentId: row.agent_id,
    deviceId: row.device_id,
    endpointUserKey: row.endpoint_user_key ?? undefined,
    iamUserId: row.iam_user_id ?? undefined,
    state: row.state,
    accessLevel: row.access_level,
    technician: row.technician as RemoteSupportSession["technician"],
    reason: row.reason,
    pendingRequest: row.pending_request as RemoteSupportSession["pendingRequest"],
    consentedAt: supportIso(row.consented_at),
    startedAt: supportIso(row.started_at),
    pausedAt: supportIso(row.paused_at),
    endedAt: supportIso(row.ended_at),
    elevationExpiresAt: supportIso(row.elevation_expires_at),
    employeeCanPause: row.employee_can_pause,
    employeeCanEnd: row.employee_can_end,
    visibleSessionBanner: row.visible_session_banner,
    clipboardSharingEnabled: row.clipboard_sharing_enabled,
    fileTransferEnabled: row.file_transfer_enabled,
    provider: row.provider,
    providerState: row.provider_state,
    auditEntries: stored.auditEntries ?? [],
    createdAt: supportIso(row.created_at)!,
  };
}
