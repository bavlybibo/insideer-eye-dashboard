import type { RiskLevel } from "@/types/risk";
import type { ResponseActionState, ResponseActionType } from "@/types/insider-risk";

export type IncidentSeverity = "critical" | "high" | "medium" | "low";
export type IncidentStatus = "new" | "investigating" | "contained" | "monitoring" | "resolved" | "false-positive";
export type IncidentPriority = "p1" | "p2" | "p3" | "p4";
export type HypothesisSource = "analyst" | "ai" | "platform_correlation";

export type IncidentCategory = "malware" | "data-protection" | "identity" | "network" | "vulnerability" | "policy";

export type IncidentEntity = {
  id: string;
  name: string;
  type: "device" | "user" | "application" | "file" | "usb" | "domain" | "policy";
  subtitle: string;
  riskLevel: RiskLevel;
};

export type IncidentEvidence = {
  id: string;
  title: string;
  source: string;
  capturedAt: string;
  summary: string;
  confidence: number;
  type: "telemetry" | "identity" | "network" | "file" | "policy";
};

export type IncidentTimelineEvent = {
  id: string;
  title: string;
  description: string;
  occurredAt: string;
  actor: string;
  tone: "danger" | "warning" | "info" | "success" | "neutral";
};

export type AttackPathStep = {
  id: string;
  label: string;
  type: "entry" | "identity" | "device" | "action" | "target";
  state: "observed" | "suspected" | "blocked";
  detail: string;
  occurredAt?: string;
  source?: string;
  confidence?: number;
  eventIds?: string[];
  evidenceIds?: string[];
  entityIds?: string[];
  detectionId?: string;
};

export type IncidentResponseActionHistory = {
  state: ResponseActionState;
  occurredAt: string;
  actor: string;
  source: "user" | "provider" | "system";
  detail?: string;
};

export type IncidentResponseAction = {
  id: string;
  type: ResponseActionType;
  state: ResponseActionState;
  reason: string;
  target: { type: "user" | "device" | "domain" | "process" | "file"; id: string };
  provider: string;
  commandId?: string;
  requestedAt: string;
  updatedAt: string;
  requestedBy: { id: string; name: string; email: string; role: string };
  approvedBy?: { id: string; name: string; email: string; role: string };
  acknowledgement?: string;
  executionResult?: string;
  verificationEvidenceIds: string[];
  failureReason?: string;
  rollbackInformation?: string;
  stateHistory: IncidentResponseActionHistory[];
};

export type IncidentRecommendation = {
  id: string;
  title: string;
  description: string;
  expectedResult: string;
  riskReduction: number;
  reversible: boolean;
  requiresApproval: boolean;
};

export type Incident = {
  id: string;
  title: string;
  summary: string;
  severity: IncidentSeverity;
  priority: IncidentPriority;
  status: IncidentStatus;
  category: IncidentCategory;
  createdAt: string;
  updatedAt: string;
  ageMinutes: number;
  assignee: string;
  assigneeInitials: string;
  department: string;
  businessImpact: "critical" | "high" | "medium" | "low";
  confidence: number;
  affectedUsers: number;
  affectedDevices: number;
  signals: number;
  source: string;
  rootCauseHypothesis: string;
  hypothesisSource?: HypothesisSource;
  hypothesisGroundedSourceCount?: number;
  hypothesisHumanReviewRequired?: boolean;
  blastRadius: string;
  decisionNeeded: string;
  assignedTeam: string;
  nextAction: string;
  blocker?: string;
  verificationState: "pending" | "verified" | "not_required";
  entities: IncidentEntity[];
  evidence: IncidentEvidence[];
  timeline: IncidentTimelineEvent[];
  attackPath: AttackPathStep[];
  recommendations: IncidentRecommendation[];
  responseActions?: IncidentResponseAction[];
  availableAssignees?: string[];
};

export type IncidentSummary = {
  open: number;
  critical: number;
  investigating: number;
  contained: number;
  meanTimeToContain: string;
  slaAtRisk: number;
};

export type IncidentCenterData = {
  metadata: {
    truthState: "live" | "stale" | "demo" | "unavailable" | "not-configured" | "error";
    provider: string;
    observedAt: string | null;
    signalsCorrelatedAt: string;
  };
  summary: IncidentSummary;
  summaryNotes: {
    open: string;
    critical: string;
    investigating: string;
    contained: string;
    meanTimeToContain: string;
    slaAtRisk: string;
  };
  incidents: Incident[];
  filterOptions: {
    severities: IncidentSeverity[];
    statuses: IncidentStatus[];
    categories: IncidentCategory[];
    assignees: string[];
  };
};

export type IncidentAction =
  | "assign"
  | "start-investigation"
  | "contain"
  | "monitor"
  | "resolve"
  | "false-positive"
  | "isolate-devices"
  | "revoke-sessions"
  | "collect-evidence";

export type IncidentActionRequest = {
  action: IncidentAction;
  incidentId: string;
  note?: string;
  assignee?: string;
  idempotencyKey?: string;
};
