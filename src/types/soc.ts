import type { AgentCommandState, AgentCommandType, AgentJsonObject, HuntingQueryInput } from "@/types/agent-control-plane";
import type { EntityScope } from "@/types/tenancy";

export type SocFleetRow = {
  agentId: string;
  deviceId: string;
  hostname: string;
  os: string;
  version: string;
  status: string;
  healthScore: number;
  lastHeartbeatAt?: string;
  policyId: string;
  policyVersion: string;
  policyState: string;
  integrityState: string;
  queueDepth: number;
  enterpriseScore?: number;
  openDetections: number;
  criticalDetections: number;
  exposureFindings: number;
  criticalExposure: number;
  pendingCommands: number;
};

export type SocFleetSummary = {
  generatedAt: string;
  total: number;
  online: number;
  degraded: number;
  offline: number;
  criticalDetections: number;
  criticalExposure: number;
  policyPending: number;
  rows: SocFleetRow[];
};

export type FleetResponseCampaign = EntityScope & {
  id: string;
  name: string;
  commandType: AgentCommandType;
  state: "draft" | "queued" | "running" | "completed" | "partial" | "failed" | "cancelled";
  reason: string;
  requestedBy: string;
  dryRun: boolean;
  targetCount: number;
  queuedCount: number;
  approvalPendingCount: number;
  completedCount: number;
  failedCount: number;
  createdAt: string;
  updatedAt: string;
};

export type FleetResponseTarget = {
  agentId: string;
  deviceId: string;
  state: AgentCommandState | "dry_run" | "failed";
  commandId?: string;
  failureReason?: string;
};

export type FleetResponseCreateInput = {
  name: string;
  commandType: AgentCommandType;
  reason: string;
  agentIds: string[];
  parameters?: AgentJsonObject;
  dryRun: boolean;
  expiresInMinutes?: number;
};

export type PolicyVersionRecord = {
  policyId: string;
  version: number;
  state: "draft" | "published" | "superseded";
  createdBy: string;
  createdAt: string;
  publishedAt?: string;
  controls: AgentJsonObject;
};

export type PolicyRolloutRecord = {
  id: string;
  policyId: string;
  version: number;
  strategy: "canary" | "pilot" | "broad";
  state: "pending" | "running" | "completed" | "partial" | "paused" | "failed";
  requestedBy: string;
  targetCount: number;
  acknowledgedCount: number;
  failedCount: number;
  createdAt: string;
  updatedAt: string;
};

export type SavedHunt = EntityScope & {
  id: string;
  name: string;
  description: string;
  ownerId: string;
  visibility: "private" | "team";
  query: HuntingQueryInput;
  createdAt: string;
  updatedAt: string;
};

export type SavedHuntCreateInput = {
  name: string;
  description?: string;
  visibility: "private" | "team";
  query: HuntingQueryInput;
};

export type SocAuditFilters = {
  eventType?: string;
  outcome?: string;
  actorId?: string;
  targetId?: string;
  search?: string;
  limit?: number;
};


export type HuntingSchedule = EntityScope & {
  id: string;
  savedQueryId: string;
  ownerId: string;
  state: "enabled" | "paused";
  cadenceMinutes: number;
  nextRunAt: string;
  lastRunAt?: string;
  lastState?: "completed" | "failed";
  failureCount: number;
  createdAt: string;
  updatedAt: string;
};

export type HuntingScheduleCreateInput = {
  savedQueryId: string;
  cadenceMinutes: number;
  enabled?: boolean;
};

export type UpdateRingName = "canary" | "pilot" | "broad" | "stable" | "manual" | "hold";

export type UpdateRingAssignment = EntityScope & {
  agentId: string;
  deviceId: string;
  hostname: string;
  desiredRing: UpdateRingName;
  observedRing?: string;
  targetVersion?: string;
  observedVersion: string;
  state: "planned" | "aligned" | "drifted" | "blocked";
  assignedBy: string;
  assignedAt: string;
  updatedAt: string;
};

export type SocSloSnapshot = {
  generatedAt: string;
  windowMinutes: number;
  fleetTotal: number;
  heartbeatFreshPercent: number;
  telemetryFreshPercent: number;
  queueHealthyPercent: number;
  commandSuccessPercent: number;
  commandP95Ms: number;
  huntP95Ms: number;
  apiTargetMs: number;
  overallState: "healthy" | "degraded" | "breached";
  objectives: Array<{
    id: string;
    label: string;
    value: number;
    target: number;
    unit: "percent" | "ms";
    state: "healthy" | "degraded" | "breached";
  }>;
};

export type GaDrillRun = EntityScope & {
  id: string;
  drillType: "console_restart" | "agent_reconnect" | "database_reconnect" | "queue_backlog";
  state: "running" | "passed" | "failed" | "aborted";
  actorId: string;
  startedAt: string;
  finishedAt?: string;
  evidence: AgentJsonObject;
};


export type GaScaleRun = EntityScope & {
  id: string;
  state: "running" | "passed" | "failed" | "aborted";
  actorId: string;
  durationSeconds: number;
  sampleCount: number;
  failureCount: number;
  p95HealthMs: number;
  maxQueueDepth: number;
  startedAt: string;
  finishedAt?: string;
  evidence: AgentJsonObject;
};


export type SocEntityType = "user" | "device" | "process" | "file" | "ip" | "domain" | "software" | "vulnerability" | "application";
export type SocEntityCriticality = "tier0" | "tier1" | "tier2" | "tier3" | "unclassified";
export type SocEntityCriticalitySource = "explicit" | "inherited" | "unclassified";
export type SocEntityEvidenceClass = "observed" | "inventory" | "exposure";

export type SocEntityGraphNode = {
  id: string;
  entityType: SocEntityType;
  label: string;
  subtitle?: string;
  riskScore: number;
  criticality: SocEntityCriticality;
  criticalitySource: SocEntityCriticalitySource;
  evidenceCount: number;
  observedAt?: string;
  source: string;
  meta?: string;
  attributes?: Record<string, string | number | boolean | null>;
};

export type SocEntityGraphEdge = {
  id: string;
  source: string;
  target: string;
  relation: string;
  evidenceClass: SocEntityEvidenceClass;
  verified: boolean;
  confidence: number;
  observedAt?: string;
  evidenceSource: string;
  eventIds: string[];
};

export type SocAttackPath = {
  id: string;
  kind: "observed_chain" | "exposure_candidate";
  state: "observed" | "candidate";
  score: number;
  confidence: number;
  sourceNodeId: string;
  targetNodeId: string;
  nodeIds: string[];
  edgeIds: string[];
  summary: string;
  reasons: string[];
};

export type SocEntityGraph = {
  generatedAt: string;
  windowHours: number;
  nodes: SocEntityGraphNode[];
  edges: SocEntityGraphEdge[];
  attackPaths: SocAttackPath[];
  summary: {
    entities: number;
    relationships: number;
    explicitCriticalAssets: number;
    elevatedRiskEntities: number;
    observedAttackPaths: number;
    exposureCandidates: number;
    truncated: boolean;
  };
};

export type EntityCriticalityRecord = EntityScope & {
  entityType: SocEntityType;
  entityId: string;
  displayName?: string;
  criticality: SocEntityCriticality;
  source: "manual" | "imported";
  rationale: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
};
