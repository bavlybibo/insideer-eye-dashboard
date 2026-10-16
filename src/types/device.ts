import type { RiskLevel } from "@/types/risk";
import type { DataAvailabilityState } from "@/types/data-availability";

export type DeviceStatus = "online" | "offline" | "isolated" | "degraded";
export type AgentStatus = "connected" | "stale" | "disconnected";
export type PatchStatus = "current" | "important" | "critical" | "unknown";
export type EncryptionStatus = "encrypted" | "partial" | "not-encrypted" | "unknown";
export type DeviceType = "laptop" | "desktop" | "server" | "virtual";
export type OperatingSystem = "Windows" | "Linux" | "macOS";

export type DeviceRiskMeasurementState = "measured" | "derived" | "contextual" | "unavailable";

export type DeviceRiskDimension = {
  id: string;
  label: string;
  score?: number;
  valueLabel: string;
  detail: string;
  measurementState: DeviceRiskMeasurementState;
  source: string;
  calculation?: string;
};

export type DeviceRiskAssessment = {
  truthState: "provider_observed" | "simulated" | "delayed" | "partial";
  calculatedAt: string;
  calculationVersion: string;
  dataCompleteness: number;
  limitations: string[];
  dimensions: DeviceRiskDimension[];
};

export type DeviceInventoryItem = {
  id: string;
  hostname: string;
  displayName: string;
  user: string;
  userEmail: string;
  department: string;
  os: OperatingSystem;
  osVersion: string;
  type: DeviceType;
  status: DeviceStatus;
  agentStatus: AgentStatus;
  riskScore: number;
  riskLevel: RiskLevel;
  healthScore: number;
  lastSeen: string;
  lastSeenMinutes: number;
  ipAddress: string;
  policy: string;
  patchStatus: PatchStatus;
  encryption: EncryptionStatus;
  vulnerabilities: number;
  criticalVulnerabilities: number;
  incidents: number;
  tags: string[];
};

export type DeviceSummary = {
  total: number;
  online: number;
  attention: number;
  isolated: number;
  offline: number;
  highRisk: number;
  highRiskThreshold: number;
  patchCompliance: number;
  agentCoverage: number;
  encryptionCoverage: number;
  staleAgents: number;
  policyConflicts: number;
};

export type DeviceFilters = {
  query: string;
  os: OperatingSystem | "all";
  department: string;
  risk: RiskLevel | "all";
  status: DeviceStatus | "all";
  policy: string;
  patch: PatchStatus | "all";
};

export type DeviceHardware = {
  manufacturer: string;
  model: string;
  serialNumber: string;
  processor: string;
  memory: string;
  storage: string;
  biosVersion: string;
};

export type DeviceSoftware = {
  id: string;
  name: string;
  version: string;
  publisher: string;
  installedAt: string;
  risk: RiskLevel | "none";
  status: "approved" | "unapproved" | "outdated";
};

export type DeviceConnection = {
  id: string;
  destination: string;
  domain: string;
  protocol: string;
  port: number;
  direction: "inbound" | "outbound";
  volume: string;
  lastSeen: string;
  risk: RiskLevel | "none";
};

export type DevicePolicy = {
  id: string;
  name: string;
  category: string;
  mode: "monitor" | "warn" | "approval" | "block" | "remediate";
  status: "enforced" | "pending" | "conflict" | "exception";
  appliedAt: string;
};

export type DeviceTimelineEvent = {
  id: string;
  title: string;
  description: string;
  timestamp: string;
  category: "security" | "system" | "policy" | "user" | "action";
  tone: "success" | "warning" | "danger" | "info" | "neutral";
  actor?: string;
};

export type DeviceFinding = {
  id: string;
  title: string;
  severity: RiskLevel;
  category: "vulnerability" | "incident" | "threat" | "configuration";
  status: "open" | "contained" | "resolved" | "accepted";
  detectedAt: string;
  description: string;
  recommendation: string;
};

export type DeviceDetail = DeviceInventoryItem & {
  enrolledAt: string;
  agentVersion: string;
  publicIp: string;
  macAddress: string;
  location: string;
  manager: string;
  hardware: DeviceHardware;
  findings: DeviceFinding[];
  software: DeviceSoftware[];
  connections: DeviceConnection[];
  policies: DevicePolicy[];
  timeline: DeviceTimelineEvent[];
  riskAssessment?: DeviceRiskAssessment;
};

export type DeviceInventoryData = {
  summary: DeviceSummary;
  devices: DeviceInventoryItem[];
  filterOptions: {
    departments: string[];
    policies: string[];
  };
  availability?: {
    state: DataAvailabilityState;
    detail: string;
    source: "native-agent" | "external-provider" | "none";
  };
};

export type DeviceAction =
  | "scan"
  | "isolate"
  | "release"
  | "collect-logs"
  | "flush-queue"
  | "restart-agent"
  | "request-update"
  | "assign-policy"
  | "remote-session";

export type DeviceActionStatus =
  | "draft"
  | "pending-approval"
  | "queued"
  | "sent-to-agent"
  | "acknowledged"
  | "running"
  | "verifying"
  | "completed"
  | "failed"
  | "rolled-back"
  | "cancelled"
  | "expired";

export type ActionImpact = {
  affectedTargets: number;
  serviceInterruption: "none" | "low" | "medium" | "high";
  reversible: boolean;
};

export type DeviceActionRequest = {
  action: DeviceAction;
  targets: string[];
  reason: string;
  ticketId?: string;
  approvalPolicyId?: string;
  idempotencyKey: string;
  expectedImpact?: ActionImpact;
  requestedAt: string;
  expiresAt?: string;
};

export type DeviceActionRecord = DeviceActionRequest & {
  id: string;
  status: DeviceActionStatus;
  progress: number;
  failureReason?: string;
  auditReference?: string;
};
