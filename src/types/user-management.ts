import type { UserRole } from "@/types/user";
import type { RiskLevel } from "@/types/risk";
import type { DataTruthState } from "@/types/insider-risk";

export type DirectoryUserStatus = "active" | "invited" | "suspended" | "inactive";

export type UserDirectoryTruthState = "live" | "stale" | "demo" | "unavailable" | "not-configured" | "error";

export type UserDirectoryProviderMetadata = {
  mode: "mock" | "api" | "agent" | "unified";
  truthState: UserDirectoryTruthState;
  label: string;
  detail: string;
  observedAt: string;
  directorySynchronizedAt: string | null;
  capabilities: {
    list: boolean;
    sync: boolean;
    invite: boolean;
    mutate: boolean;
    prepareActions: boolean;
    export: boolean;
  };
};

export type IdentityContext = {
  authority: "iam" | "endpoint_only";
  iamUserId?: string;
  endpointUserKeys: string[];
  linkState: "linked" | "unlinked" | "review";
  matchMethod?: "explicit" | "exact_username" | "unmatched";
  source?: string;
  authoritativeFields: string[];
};

export type UserSupportSummary = {
  openTickets: number;
  unreadMessages: number;
  requiresEmployeeAction: number;
  activeRemoteSessions: number;
  latestTicketId?: string;
  recentSupportSessions: Array<{
    id: string;
    ticketId: string;
    state: string;
    accessLevel: string;
    provider: string;
    observedAt: string;
  }>;
};

export type BehaviorAssessmentTruthState = DataTruthState | "unavailable";

export type UserBehaviorMetricAssessment = {
  id: string;
  label: string;
  current: number;
  baseline: number;
  peer: number;
  expectedRange: { min: number; max: number };
  unit: string;
  explanation: string;
  evidenceLabel: string;
  evidenceIds: string[];
};

export type UserBehaviorAssessment = {
  truthState: BehaviorAssessmentTruthState;
  source: string;
  calculatedAt: string;
  baselineWindow: string;
  peerGroup: string;
  scoringVersion: string;
  sampleSize: number;
  dataCompleteness: number;
  limitations: string[];
  metrics: UserBehaviorMetricAssessment[];
};
export type EmploymentType = "employee" | "contractor" | "service-account";

export type AssignedDeviceSummary = {
  id: string;
  agentId?: string;
  hostname: string;
  os: string;
  status: "healthy" | "attention" | "isolated" | "offline";
};

export type AccessEvent = {
  id: string;
  title: string;
  detail: string;
  location: string;
  occurredAt: string;
  tone: "success" | "info" | "warning" | "danger";
};

export type PermissionSummary = {
  adminRoles: number;
  systemPermissions: number;
  securityRoles: number;
  applicationAccess: number;
};

export type EndpointActivitySummary = {
  truthState: "provider_observed";
  observedAt: string;
  foregroundApplication?: {
    processName: string;
    pid?: number;
    activeSince?: string;
    switchCount?: number;
    observedAt: string;
  };
  clipboardActivity?: {
    sourceProcess?: string;
    formatCategory?: string;
    changeCount?: number;
    contentCollected: false;
    observedAt: string;
  };
  sessions: Array<{
    sessionId: number;
    resolvedUser?: string;
    sessionType?: string;
    connectionState?: string;
    lockState?: string;
    lastTransition: string;
    observedAt: string;
  }>;
  operationalTimeline: Array<{
    id: string;
    eventType: string;
    title: string;
    detail: string;
    observedAt: string;
    provenance: string;
    truthState: DataTruthState;
    behaviorTruthClass?: import("@/types/insider-risk").BehaviorTruthClass;
  }>;
  currentProcesses: Array<{
    name: string;
    pid?: number;
    startedAtEpochSeconds?: number;
    entityId?: string;
    parentEntityId?: string;
    parentName?: string;
    privileged: boolean;
    sha256?: string;
    signatureStatus?: string;
    publisher?: string;
    userSidHash?: string;
    sessionId?: number;
    foreground?: boolean;
    observedAt: string;
    confidence: number;
  }>;
  usbDevices: Array<{
    id: string;
    vendor?: string;
    product?: string;
    mountHash?: string;
    deviceClass?: string;
    isStorage?: boolean;
    approved?: boolean;
    state: "connected" | "removed";
    observedAt: string;
  }>;
  fileOperations: Array<{
    id: string;
    operation: string;
    name?: string;
    extension?: string;
    pathHash?: string;
    sha256?: string;
    classification?: string;
    sizeBytes?: number;
    boundary?: string;
    transferDirection?: string;
    usbDeviceHash?: string;
    truthClass?: import("@/types/insider-risk").BehaviorTruthClass;
    operationSemantics?: import("@/types/insider-risk").BehaviorContextV1["operationSemantics"];
    provider?: string;
    internetOriginMetadata?: boolean;
    zoneId?: number;
    nativeFileIdHash?: string;
    observedAt: string;
  }>;
  networkConnections: Array<{
    id: string;
    processName?: string;
    pid?: number;
    destination: string;
    localIp?: string;
    localPort?: number;
    remotePort?: number;
    protocol?: string;
    direction?: string;
    addressScope?: string;
    category?: string;
    approved?: boolean;
    state: "connection" | "listener";
    observedAt: string;
  }>;
  alerts: Array<{
    id: string;
    title: string;
    summary: string;
    severity: "informational" | "low" | "medium" | "high" | "critical";
    observedAt: string;
    correlationId: string;
  }>;
  counts: {
    events: number;
    activeProcesses: number;
    connectedUsbDevices: number;
    fileOperations: number;
    networkConnections: number;
    networkListeners: number;
    foregroundSwitches: number;
    clipboardChanges: number;
    alerts: number;
  };
};

export type DirectoryUser = {
  id: string;
  name: string;
  email: string;
  initials: string;
  role: UserRole;
  roleLabel: string;
  employmentType: EmploymentType;
  department: string;
  title: string;
  manager: string;
  managerTitle: string;
  managerInitials: string;
  assignedDevices: number;
  riskScore: number;
  riskLevel: RiskLevel;
  lastActivity: string;
  lastActivityMinutes: number;
  status: DirectoryUserStatus;
  location: string;
  phone: string;
  joinedAt: string;
  lastLogin: string;
  verified: boolean;
  privileged: boolean;
  permissions: PermissionSummary;
  devices: AssignedDeviceSummary[];
  accessHistory: AccessEvent[];
  behaviorAssessment?: UserBehaviorAssessment;
  endpointActivity?: EndpointActivitySummary;
  identityContext?: IdentityContext;
  supportSummary?: UserSupportSummary;
};

export type TeamInvite = {
  id: string;
  email: string;
  roleLabel: string;
  department: string;
  sentAt: string;
  expiresAt: string;
  status: "pending" | "accepted" | "expired";
};

export type UserCreationOptions = {
  departments: string[];
  managers: string[];
  roles: string[];
  defaults: {
    employee: { department: string; role: string };
    team: { department: string; role: string };
  };
};

export type TeamCoverageMetric = {
  id: string;
  label: string;
  role: UserRole;
  target: number;
};

export type RoleSummary = {
  id: string;
  name: string;
  members: number;
  description: string;
  permissions: string[];
  builtIn: boolean;
};

export type UserManagementSummary = {
  totalUsers: number;
  totalUsersDelta: number;
  itTeam: number;
  itTeamDelta: number;
  socTeam: number;
  socTeamDelta: number;
  privilegedAccounts: number;
  privilegedDelta: number;
  staleAccess: number;
  staleAccessDelta: number;
  pendingInvites: number;
  inviteDelta: number;
  mfaCoverage: number;
  mfaCoverageDelta: number;
  riskyIdentities: number;
  riskyIdentitiesDelta: number;
  directorySyncHealth: number;
  approvalQueue: number;
};

export type UserManagementData = {
  metadata: UserDirectoryProviderMetadata;
  summary: UserManagementSummary;
  users: DirectoryUser[];
  invites: TeamInvite[];
  creationOptions: UserCreationOptions;
  teamCoverage: TeamCoverageMetric[];
  roleSummaries: RoleSummary[];
  filterOptions: {
    roles: string[];
    departments: string[];
    statuses: DirectoryUserStatus[];
  };
};

export type UserAction =
  | "assign-role"
  | "start-access-review"
  | "reset-access"
  | "deactivate"
  | "reactivate"
  | "revoke-sessions"
  | "require-mfa";

export type UserActionRequest = {
  action: UserAction;
  userIds: string[];
  note?: string;
  role?: string;
  idempotencyKey?: string;
};
