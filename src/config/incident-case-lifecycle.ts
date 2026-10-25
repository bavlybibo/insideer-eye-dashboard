import type { IncidentCaseClassification, IncidentCasePhase, IncidentClosureReason } from "@/types/incident-case";
import type { IncidentSeverity } from "@/types/incident";

export const INCIDENT_CASE_PHASES: IncidentCasePhase[] = [
  "detection",
  "incident",
  "investigation",
  "decision",
  "response",
  "recovery",
  "closure",
];

export const INCIDENT_CASE_TRANSITIONS: Readonly<Record<IncidentCasePhase, readonly IncidentCasePhase[]>> = {
  detection: ["incident"],
  incident: ["investigation"],
  investigation: ["decision"],
  decision: ["investigation", "response"],
  response: ["investigation", "recovery"],
  recovery: ["investigation", "response", "closure"],
  closure: [],
};

// Direct form edits are intentionally narrower than the full lifecycle graph.
// Decision, response, recovery and closure have evidence-bound workflows that
// create accountable decision records; this list only supports scope/reopen moves.
export const INCIDENT_CASE_MANUAL_TRANSITIONS: Readonly<Record<IncidentCasePhase, readonly IncidentCasePhase[]>> = {
  detection: ["incident"],
  incident: ["investigation"],
  investigation: [],
  decision: ["investigation"],
  response: ["investigation"],
  recovery: ["investigation", "response"],
  closure: [],
};

export const INCIDENT_CASE_SLA_TARGET_MINUTES: Readonly<Record<IncidentSeverity, number>> = {
  critical: 60,
  high: 240,
  medium: 1_440,
  low: 4_320,
};

export function allowedCasePhaseOptions(current: IncidentCasePhase) {
  return [current, ...INCIDENT_CASE_MANUAL_TRANSITIONS[current]];
}


export const INCIDENT_CLOSURE_CLASSIFICATIONS: Readonly<Record<
  IncidentClosureReason,
  readonly IncidentCaseClassification[]
>> = {
  remediated: ["confirmed_malicious", "confirmed_policy_violation", "benign_true_positive"],
  false_positive: ["false_positive"],
  benign_expected: ["expected_activity", "benign_true_positive"],
  duplicate: ["duplicate"],
  insufficient_evidence: ["inconclusive"],
  risk_accepted: ["confirmed_malicious", "confirmed_policy_violation", "benign_true_positive", "inconclusive"],
  other: [
    "confirmed_malicious",
    "confirmed_policy_violation",
    "benign_true_positive",
    "false_positive",
    "expected_activity",
    "inconclusive",
    "duplicate",
  ],
};

export function allowedClosureClassifications(reason: IncidentClosureReason) {
  return INCIDENT_CLOSURE_CLASSIFICATIONS[reason];
}
