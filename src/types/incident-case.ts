import type { IncidentSeverity } from "@/types/incident";
import type { EntityScope } from "@/types/tenancy";

export type IncidentCasePhase =
  | "detection"
  | "incident"
  | "investigation"
  | "decision"
  | "response"
  | "recovery"
  | "closure";

export type IncidentCaseState = "open" | "closed" | "merged";
export type IncidentContainmentState =
  | "none"
  | "planned"
  | "pending_approval"
  | "in_progress"
  | "contained"
  | "verification_pending"
  | "verified"
  | "released"
  | "failed";

export type IncidentClosureReason =
  | "remediated"
  | "false_positive"
  | "benign_expected"
  | "duplicate"
  | "insufficient_evidence"
  | "risk_accepted"
  | "other";

export type IncidentCaseClassification =
  | "confirmed_malicious"
  | "confirmed_policy_violation"
  | "benign_true_positive"
  | "false_positive"
  | "expected_activity"
  | "inconclusive"
  | "duplicate";

export type RootCauseCategory =
  | "identity"
  | "endpoint"
  | "application"
  | "network"
  | "vulnerability"
  | "policy"
  | "user_action"
  | "configuration"
  | "unknown";

export type IncidentCase = EntityScope & {
  id: string;
  title: string;
  phase: IncidentCasePhase;
  state: IncidentCaseState;
  severity: IncidentSeverity;
  ownerId?: string;
  containmentState: IncidentContainmentState;
  slaTargetMinutes: number;
  slaDueAt: string;
  slaSource: string;
  closureReason?: IncidentClosureReason;
  classification?: IncidentCaseClassification;
  rootCauseCategory?: RootCauseCategory;
  rootCauseSummary?: string;
  mergedIntoCaseId?: string;
  version: number;
  openedAt: string;
  investigationStartedAt?: string;
  decisionRecordedAt?: string;
  responseStartedAt?: string;
  recoveryStartedAt?: string;
  closedAt?: string;
  updatedAt: string;
};

export type IncidentCaseMember = {
  incidentId: string;
  relation: "primary" | "related" | "merged" | "split";
  title: string;
  severity: IncidentSeverity;
  status: string;
  addedBy: string;
  addedAt: string;
};

export type IncidentCaseCollaborator = {
  userId: string;
  displayName: string;
  email: string;
  role: "lead" | "contributor" | "observer";
  addedBy: string;
  addedAt: string;
};

export type IncidentCaseEntry = {
  id: string;
  kind: "comment" | "analyst_note";
  body: string;
  authorId: string;
  authorLabel: string;
  createdAt: string;
  updatedAt: string;
};

export type IncidentEvidenceBookmark = {
  evidenceId: string;
  note?: string;
  bookmarkedBy: string;
  bookmarkedAt: string;
};

export type IncidentCaseDecisionType =
  | "scope"
  | "severity"
  | "containment"
  | "disposition"
  | "remediation"
  | "recovery"
  | "escalation"
  | "closure";

export type IncidentCaseDecision = {
  id: string;
  decisionType: IncidentCaseDecisionType;
  what: string;
  why: string;
  actorId: string;
  actorLabel: string;
  evidenceIds: string[];
  responseActionIds: string[];
  occurredAt: string;
};

export type IncidentCaseRelation = {
  id: string;
  sourceCaseId: string;
  targetCaseId: string;
  relation: "related" | "duplicate_of" | "merged_into" | "split_from" | "split_to";
  reason: string;
  createdBy: string;
  createdAt: string;
  peerCaseId: string;
  peerTitle: string;
  peerState: IncidentCaseState;
};

export type IncidentCaseActivity = {
  id: string;
  eventType: string;
  actorId: string;
  actorLabel: string;
  what: string;
  why: string;
  evidenceIds: string[];
  metadata: Record<string, unknown>;
  occurredAt: string;
};

export type IncidentCaseSla = {
  targetMinutes: number;
  dueAt: string;
  state: "within" | "at_risk" | "breached" | "stopped";
  elapsedMinutes: number;
  remainingMinutes: number;
  percentageConsumed: number;
};

export type IncidentCaseWorkspace = {
  case: IncidentCase;
  members: IncidentCaseMember[];
  collaborators: IncidentCaseCollaborator[];
  entries: IncidentCaseEntry[];
  bookmarks: IncidentEvidenceBookmark[];
  decisions: IncidentCaseDecision[];
  relations: IncidentCaseRelation[];
  activity: IncidentCaseActivity[];
  sla: IncidentCaseSla;
  availableCollaborators: Array<{ id: string; name: string; email: string }>;
};

export type IncidentCaseActionRequest =
  | {
      action: "update-case";
      expectedVersion: number;
      ownerId?: string | null;
      severity?: IncidentSeverity;
      phase?: IncidentCasePhase;
      reason: string;
      evidenceIds?: string[];
    }
  | {
      action: "add-collaborator";
      expectedVersion: number;
      userId: string;
      role: Exclude<IncidentCaseCollaborator["role"], "lead">;
      reason: string;
    }
  | {
      action: "remove-collaborator";
      expectedVersion: number;
      userId: string;
      reason: string;
    }
  | { action: "add-entry"; kind: IncidentCaseEntry["kind"]; body: string }
  | { action: "bookmark-evidence"; evidenceId: string; note?: string }
  | { action: "remove-bookmark"; evidenceId: string }
  | {
      action: "record-decision";
      expectedVersion: number;
      decisionType: IncidentCaseDecisionType;
      what: string;
      why: string;
      evidenceIds: string[];
      responseActionIds?: string[];
    }
  | {
      action: "set-containment";
      expectedVersion: number;
      containmentState: IncidentContainmentState;
      why: string;
      evidenceIds: string[];
      responseActionIds?: string[];
    }
  | {
      action: "close-case";
      expectedVersion: number;
      closureReason: IncidentClosureReason;
      classification: IncidentCaseClassification;
      rootCauseCategory: RootCauseCategory;
      rootCauseSummary: string;
      why: string;
      evidenceIds: string[];
      recoveryVerifiedAt?: string;
    }
  | {
      action: "link-related-case";
      expectedVersion: number;
      targetIncidentId: string;
      why: string;
      evidenceIds: string[];
    }
  | {
      action: "merge-case";
      expectedVersion: number;
      targetIncidentId: string;
      why: string;
      evidenceIds: string[];
    }
  | {
      action: "split-case";
      expectedVersion: number;
      incidentIds: string[];
      title: string;
      why: string;
      evidenceIds: string[];
    };
