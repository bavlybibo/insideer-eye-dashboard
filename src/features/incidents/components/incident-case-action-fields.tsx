"use client";
import type { Dispatch, SetStateAction } from "react";
import {
  allowedCasePhaseOptions,
  allowedClosureClassifications,
} from "@/config/incident-case-lifecycle";
import type {
  IncidentCaseClassification,
  IncidentCaseDecisionType,
  IncidentCasePhase,
  IncidentCaseWorkspace,
  IncidentClosureReason,
  IncidentContainmentState,
  RootCauseCategory,
} from "@/types/incident-case";
import type { Incident, IncidentSeverity } from "@/types/incident";
import type { IncidentCaseDrawerAction } from "@/features/incidents/components/incident-case-action.types";
import { EvidencePicker, ResponseActionPicker } from "@/features/incidents/components/incident-case-reference-pickers";

export type IncidentCaseFormState = {
  ownerId: string;
  severity: IncidentSeverity;
  phase: IncidentCasePhase;
  decisionType: IncidentCaseDecisionType;
  what: string;
  containmentState: IncidentContainmentState;
  closureReason: IncidentClosureReason;
  classification: IncidentCaseClassification;
  rootCauseCategory: RootCauseCategory;
  rootCauseSummary: string;
  recoveryVerifiedAt: string;
  targetIncidentId: string;
  splitIncidentIds: string[];
  splitTitle: string;
  responseActionIds: string[];
};

const severities: IncidentSeverity[] = ["low", "medium", "high", "critical"];
const decisionTypes: IncidentCaseDecisionType[] = [
  "scope",
  "severity",
  "containment",
  "disposition",
  "remediation",
  "recovery",
  "escalation",
];
const containmentStates: IncidentContainmentState[] = [
  "none",
  "planned",
  "pending_approval",
  "in_progress",
  "contained",
  "verification_pending",
  "verified",
  "released",
  "failed",
];
const closureReasons: IncidentClosureReason[] = [
  "remediated",
  "false_positive",
  "benign_expected",
  "duplicate",
  "insufficient_evidence",
  "risk_accepted",
  "other",
];
const rootCauseCategories: RootCauseCategory[] = [
  "identity",
  "endpoint",
  "application",
  "network",
  "vulnerability",
  "policy",
  "user_action",
  "configuration",
  "unknown",
];

export function IncidentCaseActionFields({
  action,
  incident,
  workspace,
  relatedIncidents,
  form,
  setForm,
  reason,
  setReason,
  evidenceIds,
  setEvidenceIds,
}: {
  action: IncidentCaseDrawerAction;
  incident: Incident;
  workspace: IncidentCaseWorkspace;
  relatedIncidents: Incident[];
  form: IncidentCaseFormState;
  setForm: Dispatch<SetStateAction<IncidentCaseFormState>>;
  reason: string;
  setReason: (value: string) => void;
  evidenceIds: string[];
  setEvidenceIds: (value: string[]) => void;
}) {
  const current = workspace.case;
  const targets = relatedIncidents.filter(
    (item) => !workspace.members.some((member) => member.incidentId === item.id),
  );
  const update = <K extends keyof IncidentCaseFormState,>(
    key: K,
    value: IncidentCaseFormState[K],
  ) => setForm((existing) => ({ ...existing, [key]: value }));
  const allowedClassifications = allowedClosureClassifications(form.closureReason);

  return (
    <>
      {action === "update" ? (
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-sm font-medium">
            Owner
            <select
              className="mt-1 h-10 w-full rounded-lg ie-outline bg-background px-2"
              onChange={(event) => update("ownerId", event.target.value)}
              value={form.ownerId}
            >
              <option value="">Unassigned</option>
              {workspace.availableCollaborators.map((user) => (
                <option key={user.id} value={user.id}>{user.name}</option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium">
            Severity
            <select
              className="mt-1 h-10 w-full rounded-lg ie-outline bg-background px-2"
              onChange={(event) => update("severity", event.target.value as IncidentSeverity)}
              value={form.severity}
            >
              {severities.map((value) => <option key={value}>{value}</option>)}
            </select>
          </label>
          <label className="text-sm font-medium">
            Phase
            <select
              className="mt-1 h-10 w-full rounded-lg ie-outline bg-background px-2"
              onChange={(event) => update("phase", event.target.value as IncidentCasePhase)}
              value={form.phase}
            >
              {allowedCasePhaseOptions(current.phase).map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
        </div>
      ) : null}

      {action === "decision" ? (
        <div className="grid gap-3 sm:grid-cols-[13rem_1fr]">
          <label className="text-sm font-medium">
            Decision type
            <select
              className="mt-1 h-10 w-full rounded-lg ie-outline bg-background px-2"
              onChange={(event) => update(
                "decisionType",
                event.target.value as IncidentCaseDecisionType,
              )}
              value={form.decisionType}
            >
              {decisionTypes.map((value) => <option key={value}>{value}</option>)}
            </select>
          </label>
          <label className="text-sm font-medium">
            What
            <input
              className="mt-1 h-10 w-full rounded-lg ie-outline bg-background px-3"
              onChange={(event) => update("what", event.target.value)}
              placeholder="Decision taken"
              value={form.what}
            />
          </label>
        </div>
      ) : null}

      {action === "containment" ? (
        <label className="block text-sm font-medium">
          Containment state
          <select
            className="mt-1 h-10 w-full rounded-lg ie-outline bg-background px-2"
            onChange={(event) => update(
              "containmentState",
              event.target.value as IncidentContainmentState,
            )}
            value={form.containmentState}
          >
            {containmentStates.map((value) => <option key={value}>{value}</option>)}
          </select>
        </label>
      ) : null}

      {action === "closure" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-medium">
            Resolution reason
            <select
              className="mt-1 h-10 w-full rounded-lg ie-outline bg-background px-2"
              onChange={(event) => {
                const closureReason = event.target.value as IncidentClosureReason;
                const nextClassifications = allowedClosureClassifications(closureReason);
                setForm((existing) => ({
                  ...existing,
                  closureReason,
                  classification: nextClassifications.includes(existing.classification)
                    ? existing.classification
                    : nextClassifications[0],
                }));
              }}
              value={form.closureReason}
            >
              {closureReasons.map((value) => <option key={value}>{value}</option>)}
            </select>
          </label>
          <label className="text-sm font-medium">
            Classification
            <select
              className="mt-1 h-10 w-full rounded-lg ie-outline bg-background px-2"
              onChange={(event) => update(
                "classification",
                event.target.value as IncidentCaseClassification,
              )}
              value={form.classification}
            >
              {allowedClassifications.map((value) => <option key={value}>{value}</option>)}
            </select>
          </label>
          <label className="text-sm font-medium">
            Root cause category
            <select
              className="mt-1 h-10 w-full rounded-lg ie-outline bg-background px-2"
              onChange={(event) => update(
                "rootCauseCategory",
                event.target.value as RootCauseCategory,
              )}
              value={form.rootCauseCategory}
            >
              {rootCauseCategories.map((value) => <option key={value}>{value}</option>)}
            </select>
          </label>
          <label className="text-sm font-medium">
            Recovery verified at
            <input
              className="mt-1 h-10 w-full rounded-lg ie-outline bg-background px-3"
              onChange={(event) => update("recoveryVerifiedAt", event.target.value)}
              type="datetime-local"
              value={form.recoveryVerifiedAt}
            />
          </label>
          <label className="text-sm font-medium sm:col-span-2">
            Root cause summary
            <textarea
              className="mt-1 min-h-24 w-full rounded-lg ie-outline bg-background p-3"
              onChange={(event) => update("rootCauseSummary", event.target.value)}
              value={form.rootCauseSummary}
            />
          </label>
        </div>
      ) : null}

      {action === "merge" || action === "relate" ? (
        <label className="block text-sm font-medium">
          {action === "merge" ? "Target incident to merge into" : "Related incident"}
          <select
            className="mt-1 h-10 w-full rounded-lg ie-outline bg-background px-2"
            onChange={(event) => update("targetIncidentId", event.target.value)}
            value={form.targetIncidentId}
          >
            <option value="">Select target</option>
            {targets.map((item) => (
              <option key={item.id} value={item.id}>{item.id} · {item.title}</option>
            ))}
          </select>
        </label>
      ) : null}

      {action === "split" ? (
        <div className="space-y-3">
          <label className="block text-sm font-medium">
            New case title
            <input
              className="mt-1 h-10 w-full rounded-lg ie-outline bg-background px-3"
              onChange={(event) => update("splitTitle", event.target.value)}
              value={form.splitTitle}
            />
          </label>
          <fieldset className="rounded-xl border border-border/70 p-3">
            <legend className="px-1 text-sm font-semibold">Move incident members</legend>
            {workspace.members.map((member) => (
              <label className="mt-2 flex items-center gap-2 text-sm" key={member.incidentId}>
                <input
                  checked={form.splitIncidentIds.includes(member.incidentId)}
                  onChange={(event) => update(
                    "splitIncidentIds",
                    event.target.checked
                      ? [...form.splitIncidentIds, member.incidentId]
                      : form.splitIncidentIds.filter((id) => id !== member.incidentId),
                  )}
                  type="checkbox"
                />
                {member.incidentId} · {member.title}
              </label>
            ))}
          </fieldset>
        </div>
      ) : null}

      <label className="block text-sm font-medium">
        Why
        <textarea
          className="mt-1 min-h-24 w-full rounded-lg ie-outline bg-background p-3"
          onChange={(event) => setReason(event.target.value)}
          placeholder="Rationale, change context and reviewer expectation…"
          value={reason}
        />
      </label>

      {action === "decision" || action === "containment" ? (
        <ResponseActionPicker
          incident={incident}
          selected={form.responseActionIds}
          setSelected={(responseActionIds) => update("responseActionIds", responseActionIds)}
        />
      ) : null}
      <EvidencePicker incident={incident} selected={evidenceIds} setSelected={setEvidenceIds} />
    </>
  );
}
