import type { EntityScope } from "@/types/tenancy";
import type { RemoteSupportSession } from "@/types/support-remote";

export * from "@/types/support-remote";

export const supportTicketStates = [
  "open",
  "triaged",
  "assigned",
  "in_progress",
  "waiting_on_employee",
  "waiting_on_it",
  "resolved",
  "closed",
] as const;
export type SupportTicketState = (typeof supportTicketStates)[number];
export const supportPriorities = ["low", "normal", "high", "urgent"] as const;
export type SupportPriority = (typeof supportPriorities)[number];
export const supportTeams = ["it_service_desk", "security_operations", "endpoint_operations"] as const;
export type SupportTeam = (typeof supportTeams)[number];
export const supportResolutionCodes = [
  "resolved",
  "user_education",
  "configuration_change",
  "policy_change",
  "software_fix",
  "hardware_fix",
  "duplicate",
  "not_reproducible",
  "security_containment",
  "other",
] as const;
export type SupportResolutionCode = (typeof supportResolutionCodes)[number];
export const supportHistoryActions = [
  "created",
  "triaged",
  "assigned",
  "reassigned",
  "state_changed",
  "priority_changed",
  "sla_paused",
  "sla_resumed",
  "note_added",
  "resolved",
  "reopened",
  "escalated",
  "closed",
] as const;
export type SupportHistoryAction = (typeof supportHistoryActions)[number];
export const supportMessageRoles = ["employee", "it_support", "security_team", "system"] as const;
export type SupportMessageRole = (typeof supportMessageRoles)[number];
export const supportMessageKinds = ["chat", "security_prompt", "ticket_status", "system_notice"] as const;
export type SupportMessageKind = (typeof supportMessageKinds)[number];
export const supportDeliveryStates = ["queued", "sent", "delivered", "displayed", "acknowledged", "replied"] as const;
export type SupportDeliveryState = (typeof supportDeliveryStates)[number];

export type SupportTicket = EntityScope & {
  id: string;
  agentId: string;
  deviceId: string;
  endpointUserKey?: string;
  iamUserId?: string;
  category: string;
  title: string;
  state: SupportTicketState;
  priority: SupportPriority;
  owner: string;
  assignedTeam: SupportTeam;
  assigneeIamUserId?: string;
  assigneeName?: string;
  firstResponseDueAt: string;
  resolutionDueAt: string;
  firstRespondedAt?: string;
  resolvedAt?: string;
  closedAt?: string;
  slaPausedAt?: string;
  slaPausedSeconds: number;
  resolutionCode?: SupportResolutionCode;
  resolutionSummary?: string;
  reopenCount: number;
  reopenedAt?: string;
  escalatedAt?: string;
  escalationReason?: string;
  createdAt: string;
  updatedAt: string;
  relatedEventId?: string;
  unreadMessages: number;
  requiresEmployeeAction: boolean;
  demo?: boolean;
};

export type SupportMessage = EntityScope & {
  id: string;
  ticketId: string;
  agentId: string;
  senderRole: SupportMessageRole;
  senderDisplayName: string;
  body: string;
  kind: SupportMessageKind;
  deliveryState: SupportDeliveryState;
  createdAt: string;
  deliveredAt?: string;
  displayedAt?: string;
  acknowledgedAt?: string;
  repliedAt?: string;
  requiresAcknowledgement: boolean;
  quickReplies: string[];
  relatedEventId?: string;
};

export type SupportInternalNote = EntityScope & {
  id: string;
  ticketId: string;
  authorIamUserId: string;
  authorName: string;
  body: string;
  createdAt: string;
};

export type SupportTicketHistoryEntry = EntityScope & {
  id: string;
  ticketId: string;
  action: SupportHistoryAction;
  actorIamUserId?: string;
  actorName: string;
  summary: string;
  fromState?: SupportTicketState;
  toState?: SupportTicketState;
  fromTeam?: SupportTeam;
  toTeam?: SupportTeam;
  assigneeIamUserId?: string;
  createdAt: string;
};

export type SupportAssignee = {
  id: string;
  name: string;
  email: string;
  role: string;
};

export type SupportSlaState = "ok" | "at_risk" | "breached" | "paused" | "met";
export type SupportSlaSnapshot = {
  firstResponse: SupportSlaState;
  resolution: SupportSlaState;
  firstResponseRemainingMs?: number;
  resolutionRemainingMs?: number;
};

export type SupportLifecycleActionInput =
  | { action: "triage" | "start_progress" | "wait_employee" | "wait_it" }
  | { action: "resolve"; resolutionCode: SupportResolutionCode; resolutionSummary: string }
  | { action: "reopen"; reason: string }
  | { action: "escalate"; reason: string; targetTeam: SupportTeam }
  | { action: "close" };

export type SupportReceipt = EntityScope & {
  id: string;
  messageId: string;
  agentId: string;
  state: SupportDeliveryState;
  observedAt: string;
  actor: string;
  replyRecorded: boolean;
};

export type AgentSupportTicketView = Pick<
  SupportTicket,
  | "id"
  | "category"
  | "title"
  | "state"
  | "priority"
  | "owner"
  | "assignedTeam"
  | "assigneeName"
  | "firstResponseDueAt"
  | "resolutionDueAt"
  | "firstRespondedAt"
  | "slaPausedAt"
  | "slaPausedSeconds"
  | "resolvedAt"
  | "closedAt"
  | "resolutionCode"
  | "resolutionSummary"
  | "reopenCount"
  | "reopenedAt"
  | "escalatedAt"
  | "createdAt"
  | "updatedAt"
  | "relatedEventId"
  | "unreadMessages"
  | "requiresEmployeeAction"
  | "demo"
> & {
  contractVersion: "employee-support-r7-v2";
};

export type AgentSupportMessageView = Pick<
  SupportMessage,
  | "id"
  | "ticketId"
  | "senderRole"
  | "senderDisplayName"
  | "body"
  | "kind"
  | "deliveryState"
  | "createdAt"
  | "deliveredAt"
  | "displayedAt"
  | "acknowledgedAt"
  | "repliedAt"
  | "requiresAcknowledgement"
  | "quickReplies"
  | "relatedEventId"
>;

export type AgentSupportSync = {
  tickets: AgentSupportTicketView[];
  messages: AgentSupportMessageView[];
  remoteSupportSessions: RemoteSupportSession[];
  remoteSupportAvailable: boolean;
  remoteSupportProvider: string;
  serverTime: string;
  cursor: string;
};

export type AgentSupportDelta = {
  schemaVersion: "2.0";
  transport: "support-delta-v2";
  correlationId: string;
  authorityVersion: "1.5";
  authorityBundleSha256: string;
  continuity: "continuous" | "snapshot_required";
  resetReason?: "initial_snapshot" | "malformed_cursor" | "expired_cursor" | "future_cursor";
  cursor: string;
  serverTime: string;
  hasMore: boolean;
  upserts: {
    tickets: AgentSupportTicketView[];
    messages: AgentSupportMessageView[];
    remoteSupportSessions: RemoteSupportSession[];
  };
  removals: {
    ticketIds: string[];
    messageIds: string[];
    remoteSupportSessionIds: string[];
  };
  remoteSupportAvailable: boolean;
  remoteSupportProvider: string;
};

export const supportRealtimeEventTypes = [
  "ticket.created",
  "ticket.updated",
  "ticket.deleted",
  "message.created",
  "message.updated",
  "message.receipt",
  "session.created",
  "session.updated",
  "session.audit",
  "provider.event",
  "note.created",
  "ticket.history",
] as const;
export type SupportRealtimeEventType = (typeof supportRealtimeEventTypes)[number];
export type SupportRealtimeStatus = "connecting" | "live" | "reconnecting" | "paused";
export type SupportRealtimeEvent = {
  cursor: string;
  type: SupportRealtimeEventType;
  ticketId?: string;
  sessionId?: string;
  messageId?: string;
  occurredAt: string;
};

export type SupportQueueFilter =
  | "all"
  | "needs_it"
  | "needs_employee"
  | "urgent"
  | "remote"
  | "awaiting_read"
  | "unassigned"
  | "sla_risk";

export type SupportIdentitySummary = {
  id: string;
  name: string;
  email: string;
  authority: "iam" | "endpoint_only";
};

export type SupportQueueSummary = {
  openTickets: number;
  needsIt: number;
  needsEmployee: number;
  urgent: number;
  unread: number;
  activeRemoteSessions: number;
  unlinkedTickets: number;
  unassignedTickets: number;
  slaAtRisk: number;
  slaBreached: number;
};

export type SupportPageInfo = {
  limit: number;
  hasMore: boolean;
  nextCursor?: string;
};

export type SupportQueueItem = {
  ticket: SupportTicket;
  identity?: SupportIdentitySummary;
  hasActiveRemoteSession: boolean;
  nextAction: string;
  blocker?: string;
  verificationState: "pending" | "verified" | "not_required";
};

export type SupportQueuePage = {
  items: SupportQueueItem[];
  summary: SupportQueueSummary;
  pageInfo: SupportPageInfo;
  observedAt: string;
};

export type SupportConversationPage = {
  messages: SupportMessage[];
  pageInfo: SupportPageInfo;
};

export type SupportTicketDetail = {
  ticket: SupportTicket;
  identity?: SupportIdentitySummary;
  conversation: SupportConversationPage;
  sessions: RemoteSupportSession[];
  internalNotes: SupportInternalNote[];
  history: SupportTicketHistoryEntry[];
  assignees: SupportAssignee[];
  observedAt: string;
};

/** @deprecated Use SupportQueuePage + SupportTicketDetail. Kept for compatibility with older consumers. */
export type SupportWorkspace = {
  tickets: SupportTicket[];
  messages: SupportMessage[];
  sessions: RemoteSupportSession[];
  summary: SupportQueueSummary;
  observedAt: string;
};

export type AgentSupportContext = {
  tickets: SupportTicket[];
  messages: SupportMessage[];
  sessions: RemoteSupportSession[];
  summary: { openTickets: number; needsEmployee: number; activeSessions: number; unread: number };
  commandTrust: {
    configured: boolean;
    keyId?: string;
    algorithm: "ed25519";
    trustRootProvisioning: "out_of_band_agent_config";
  };
};
