import type {
  ActorReference,
  ApprovalState,
  BusinessImpact,
  DecisionLifecycleState,
  DecisionOutcomeState,
  DecisionSeverity,
  DecisionUrgency,
  EntityReference,
  ProviderReference,
  Reversibility,
  ScopeReference,
  TelemetryState,
} from "@/types/decision-control-plane/core";
import type { DecisionEvidence } from "@/types/decision-control-plane/evidence";

export type DecisionApproval = {
  id: string;
  state: ApprovalState;
  role: string;
  approver: string;
  approverRef?: ActorReference;
  requiredBy: string;
  decidedAt?: string;
  reason?: string;
};

export type DecisionVerification = {
  id: string;
  rule: string;
  owner: string;
  ownerRef?: ActorReference;
  state: "pending" | "running" | "passed" | "failed" | "not_required";
  expectedBy?: string;
  result?: string;
  measuredAt?: string;
  evidenceIds?: string[];
};

export type DecisionSideEffect = {
  id: string;
  description: string;
  severity: "low" | "medium" | "high";
  resolved: boolean;
};

export type DecisionOutcome = {
  state: DecisionOutcomeState;
  expectedRiskReduction?: number;
  actualRiskReduction?: number;
  expectedDurationMinutes?: number;
  actualDurationMinutes?: number;
  measuredAt?: string;
  measuredBy?: ActorReference;
  verificationIds: string[];
  recommendationAccuracy?: number;
  sideEffects: DecisionSideEffect[];
  notes?: string;
  rollbackState: "not_needed" | "available" | "proposed" | "executed" | "failed";
  providerExecutionState: "not_started" | "queued" | "running" | "succeeded" | "failed";
  serviceDisruption?: string;
  analystRating?: number;
  recommendationAccurate?: boolean;
};

export type DecisionAuditEvent = {
  id: string;
  at: string;
  actor: string;
  actorRef?: ActorReference;
  event: string;
  detail: string;
  auditReference: string;
  type?: DecisionReplayEvent["type"];
  state?: DecisionReplayEvent["state"];
  provider?: ProviderReference;
  evidenceIds?: string[];
  entityIds?: string[];
};

export type DecisionReplayEvent = {
  id: string;
  timestamp: string;
  type:
    | "signal"
    | "correlation"
    | "evidence_added"
    | "risk_changed"
    | "decision_created"
    | "assigned"
    | "note_added"
    | "approval_requested"
    | "approval_completed"
    | "request_submitted"
    | "execution_started"
    | "execution_completed"
    | "verification"
    | "outcome"
    | "rollback";
  title: string;
  description?: string;
  actor?: ActorReference;
  provider?: ProviderReference;
  evidenceIds?: string[];
  entityIds?: string[];
  state: "completed" | "failed" | "pending" | "skipped";
  auditReference?: string;
};

export type DecisionLifecycleTransition = {
  from: DecisionLifecycleState;
  to: DecisionLifecycleState;
  label: string;
  requiresReason?: boolean;
  requiresApproval?: boolean;
  terminal?: boolean;
};

export type DecisionLifecycleHistoryItem = {
  id: string;
  from?: DecisionLifecycleState;
  to: DecisionLifecycleState;
  actor: ActorReference;
  reason?: string;
  timestamp: string;
  auditReference: string;
};

export type DecisionAction = {
  id: string;
  label: string;
  description: string;
  rank: number;
  expectedImpact: number;
  effort: "low" | "medium" | "high";
  disruption: "none" | "low" | "medium" | "high";
  reversibility: Reversibility;
  requiredPermission: string;
  executionReadiness: number;
  requiresApproval: boolean;
};

export type SecurityOperatingIndexFactor = {
  id: string;
  label: string;
  value: number;
  direction: "positive" | "negative" | "neutral";
  category:
    | "endpoint"
    | "identity"
    | "network"
    | "policy"
    | "patch"
    | "telemetry"
    | "decision"
    | "application"
    | "data";
  explanation?: string;
  sourceIds: string[];
};

export type SecurityOperatingIndex = {
  score: number;
  previousScore?: number;
  trend?: number;
  calculatedAt: string;
  scope: ScopeReference;
  confidence?: number;
  dataCompleteness?: number;
  telemetryState: TelemetryState;
  providerSources: ProviderReference[];
  breakdown: SecurityOperatingIndexFactor[];
  missingTelemetry?: string[];
};

/** @deprecated Use SecurityOperatingIndexFactor. */

export type OperationalIntelligenceItem = {
  id: string;
  title: string;
  summary: string;
  sourceType:
    | "platform_observed"
    | "rule_derived"
    | "ai_inferred"
    | "analyst_added"
    | "external_intelligence";
  sourceIds: string[];
  confidence?: number;
  updatedAt: string;
  affectedEntities: EntityReference[];
  businessImpact?: BusinessImpact;
  riskMovement?: number;
  evidenceIds: string[];
  relatedDecisionId?: string;
  missingTelemetry?: string[];
  explanation?: string;
  analystReviewRequired?: boolean;
};

export type DecisionRelationship = {
  sourceId: string;
  targetId: string;
  relationship: string;
  confidence: number;
};

export type Decision = {
  id: string;
  version: number;
  updatedAt: string;
  title: string;
  summary: string;
  severity: DecisionSeverity;
  urgency: DecisionUrgency;
  priority: number;
  riskScore: number;
  businessImpact: BusinessImpact;
  lifecycleState: DecisionLifecycleState;
  previousLifecycleState?: DecisionLifecycleState;
  lifecycleHistory?: DecisionLifecycleHistoryItem[];
  owner: string;
  ownerRef?: ActorReference;
  assignee: string;
  assigneeRef?: ActorReference;
  createdAt: string;
  stateEnteredAt: string;
  dueAt: string;
  slaMinutes: number;
  changeWindow?: { startsAt: string; endsAt: string; label: string };
  consequenceOfDelay: string;
  escalationThreshold: string;
  blockingCondition?: string;
  blockedReason?: string;
  confidence: number;
  reversibility: Reversibility;
  executionProvider: string;
  relatedIncidentId?: string;
  relatedEntities: EntityReference[];
  relationships: DecisionRelationship[];
  evidence: DecisionEvidence;
  approvals: DecisionApproval[];
  verifications: DecisionVerification[];
  actions: DecisionAction[];
  outcome: DecisionOutcome;
  auditHistory: DecisionAuditEvent[];
  replayEvents?: DecisionReplayEvent[];
  finalOutcome?: string;
};

