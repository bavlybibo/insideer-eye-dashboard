import type { EntityScope } from "@/types/tenancy";

export const remoteSupportSessionStates = ["requested", "waiting_for_consent", "active", "paused", "ended", "declined", "expired", "failed"] as const;
export type RemoteSupportSessionState = (typeof remoteSupportSessionStates)[number];
export const remoteSupportAccessLevels = ["view_only", "control", "elevated"] as const;
export type RemoteSupportAccessLevel = (typeof remoteSupportAccessLevels)[number];
export const remoteSupportRequestKinds = ["start_view", "upgrade_control", "elevation"] as const;
export type RemoteSupportRequestKind = (typeof remoteSupportRequestKinds)[number];

export const remoteSupportProviderCapabilities = ["screen_view", "mouse_keyboard_control", "multi_monitor_virtual_desktop", "jit_elevation_broker", "typed_it_actions"] as const;
export type RemoteSupportProviderCapability = (typeof remoteSupportProviderCapabilities)[number];
export type RemoteSupportMediaState = {
  state?: string;
  transport?: string;
  encrypted?: boolean;
  displayCount?: number;
  width?: number;
  height?: number;
  targetFps?: number;
  observedFps?: number;
  framesSent?: number;
  framesDropped?: number;
  acceptedInputEvents?: number;
  rejectedInputEvents?: number;
  lastFrameAt?: string;
  lastInputAt?: string;
  secureDesktopSupported?: boolean;
  providerDetail?: string;
  [key: string]: unknown;
};

export const remoteSupportItActions = ["run_connection_test", "collect_diagnostics", "flush_dns", "renew_ip", "restart_explorer", "restart_print_spooler", "restart_windows_audio", "refresh_policy", "restart_agent"] as const;
export type RemoteSupportItAction = (typeof remoteSupportItActions)[number];
export const remoteSupportInputKinds = ["pointer_move", "pointer_button_down", "pointer_button_up", "wheel", "key_down", "key_up"] as const;
export type RemoteSupportInputKind = (typeof remoteSupportInputKinds)[number];
export type RemoteSupportInputEvent = {
  sessionId: string; sequence: number; kind: RemoteSupportInputKind; x?: number; y?: number; button?: string; wheelDelta?: number; virtualKey?: number; observedAt: string;
};
export type RemoteSupportItActionReceipt = {
  actionId: string; sessionId: string; action: RemoteSupportItAction; success: boolean; summary: string; observedAt: string; accessLevel: RemoteSupportAccessLevel;
};

export type RemoteSupportTechnician = {
  technicianId: string;
  displayName: string;
  role: string;
  organization: string;
  identityVerified: boolean;
  avatarInitials: string;
};

export type RemoteSupportPermissionRequest = {
  kind: RemoteSupportRequestKind;
  requestedLevel: RemoteSupportAccessLevel;
  requestedAt: string;
  expiresAt: string;
  reason: string;
  requiresEmployeeConsent: true;
};

export type RemoteSupportAuditEntry = EntityScope & {
  id: string;
  sessionId: string;
  eventType: string;
  actor: string;
  summary: string;
  observedAt: string;
  accessLevel?: RemoteSupportAccessLevel;
};

export type RemoteSupportSession = EntityScope & {
  id: string;
  ticketId: string;
  agentId: string;
  deviceId: string;
  endpointUserKey?: string;
  iamUserId?: string;
  state: RemoteSupportSessionState;
  accessLevel: RemoteSupportAccessLevel;
  technician: RemoteSupportTechnician;
  reason: string;
  createdAt: string;
  consentedAt?: string;
  startedAt?: string;
  pausedAt?: string;
  endedAt?: string;
  elevationExpiresAt?: string;
  pendingRequest?: RemoteSupportPermissionRequest;
  employeeCanPause: boolean;
  employeeCanEnd: boolean;
  visibleSessionBanner: boolean;
  clipboardSharingEnabled: boolean;
  fileTransferEnabled: boolean;
  provider: string;
  providerState: string;
  providerCapabilities?: RemoteSupportProviderCapability[];
  mediaState?: RemoteSupportMediaState;
  itActionsAvailable?: RemoteSupportItAction[];
  lastItAction?: RemoteSupportItActionReceipt;
  auditEntries: RemoteSupportAuditEntry[];
};
