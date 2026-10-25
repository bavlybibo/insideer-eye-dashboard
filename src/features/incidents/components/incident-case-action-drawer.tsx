"use client";

import { LoaderCircle, ShieldCheck } from "lucide-react";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import {
  IncidentCaseActionFields,
  type IncidentCaseFormState,
} from "@/features/incidents/components/incident-case-action-fields";
import { requestIncidentCaseAction } from "@/services/incident-case.client";
import type { IncidentCaseActionRequest, IncidentCaseWorkspace } from "@/types/incident-case";
import type { Incident } from "@/types/incident";
import type { IncidentCaseDrawerAction } from "@/features/incidents/components/incident-case-action.types";

export type { IncidentCaseDrawerAction } from "@/features/incidents/components/incident-case-action.types";

const copy: Record<IncidentCaseDrawerAction, { title: string; description: string; submit: string }> = {
  update: {
    title: "Update case",
    description: "Change accountable ownership, severity or lifecycle phase with an explicit rationale.",
    submit: "Save case",
  },
  decision: {
    title: "Record decision",
    description: "Create an immutable Who / What / Why / Evidence / When decision record.",
    submit: "Record decision",
  },
  containment: {
    title: "Update containment state",
    description: "Record containment governance separately from endpoint command/provider execution truth.",
    submit: "Record containment",
  },
  closure: {
    title: "Close case",
    description: "Require disposition, root cause, evidence and recovery proof before completing the case.",
    submit: "Close case",
  },
  relate: {
    title: "Relate case",
    description: "Link another incident case for analyst context without merging membership or evidence.",
    submit: "Relate case",
  },
  merge: {
    title: "Merge case",
    description: "Move incident membership while preserving source incidents and evidence lineage.",
    submit: "Merge case",
  },
  split: {
    title: "Split case",
    description: "Create a bounded child case without resetting the original investigation SLA clock.",
    submit: "Split case",
  },
};

export function IncidentCaseActionDrawer({
  action,
  incident,
  workspace,
  relatedIncidents,
  onClose,
  onComplete,
}: {
  action: IncidentCaseDrawerAction;
  incident: Incident;
  workspace: IncidentCaseWorkspace;
  relatedIncidents: Incident[];
  onClose: () => void;
  onComplete: (message: string) => void;
}) {
  const current = workspace.case;
  const targets = useMemo(
    () => relatedIncidents.filter(
      (item) => !workspace.members.some((member) => member.incidentId === item.id),
    ),
    [relatedIncidents, workspace.members],
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [reason, setReason] = useState("");
  const [evidenceIds, setEvidenceIds] = useState<string[]>([]);
  const [form, setForm] = useState<IncidentCaseFormState>({
    ownerId: current.ownerId ?? "",
    severity: current.severity,
    phase: current.phase,
    decisionType: "disposition",
    what: "",
    containmentState: current.containmentState,
    closureReason: "remediated",
    classification: "confirmed_policy_violation",
    rootCauseCategory: "unknown",
    rootCauseSummary: "",
    recoveryVerifiedAt: "",
    targetIncidentId: targets[0]?.id ?? "",
    splitIncidentIds: [],
    splitTitle: "",
    responseActionIds: [],
  });

  function makePayload(): IncidentCaseActionRequest {
    if (action === "update") {
      return {
        action: "update-case",
        expectedVersion: current.version,
        ownerId: form.ownerId !== (current.ownerId ?? "") ? form.ownerId || null : undefined,
        severity: form.severity !== current.severity ? form.severity : undefined,
        phase: form.phase !== current.phase ? form.phase : undefined,
        reason,
        evidenceIds,
      };
    }
    if (action === "decision") {
      return {
        action: "record-decision",
        expectedVersion: current.version,
        decisionType: form.decisionType,
        what: form.what,
        why: reason,
        evidenceIds,
        responseActionIds: form.responseActionIds,
      };
    }
    if (action === "containment") {
      return {
        action: "set-containment",
        expectedVersion: current.version,
        containmentState: form.containmentState,
        why: reason,
        evidenceIds,
        responseActionIds: form.responseActionIds,
      };
    }
    if (action === "closure") {
      return {
        action: "close-case",
        expectedVersion: current.version,
        closureReason: form.closureReason,
        classification: form.classification,
        rootCauseCategory: form.rootCauseCategory,
        rootCauseSummary: form.rootCauseSummary,
        why: reason,
        evidenceIds,
        recoveryVerifiedAt: form.recoveryVerifiedAt
          ? new Date(form.recoveryVerifiedAt).toISOString()
          : undefined,
      };
    }
    if (action === "relate") {
      return {
        action: "link-related-case",
        expectedVersion: current.version,
        targetIncidentId: form.targetIncidentId,
        why: reason,
        evidenceIds,
      };
    }
    if (action === "merge") {
      return {
        action: "merge-case",
        expectedVersion: current.version,
        targetIncidentId: form.targetIncidentId,
        why: reason,
        evidenceIds,
      };
    }
    return {
      action: "split-case",
      expectedVersion: current.version,
      incidentIds: form.splitIncidentIds,
      title: form.splitTitle,
      why: reason,
      evidenceIds,
    };
  }

  async function submit() {
    setPending(true);
    setError("");
    try {
      await requestIncidentCaseAction(incident.id, makePayload());
      onComplete(copy[action].submit);
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Case operation failed.");
    } finally {
      setPending(false);
    }
  }

  const updateChanged = form.ownerId !== (current.ownerId ?? "")
    || form.severity !== current.severity
    || form.phase !== current.phase;
  const requiresEvidence = action !== "update"
    || form.severity !== current.severity
    || form.phase !== current.phase;
  const formIncomplete = !reason.trim()
    || (action === "update" && !updateChanged)
    || (requiresEvidence && evidenceIds.length === 0)
    || (action === "decision" && !form.what.trim())
    || (action === "closure" && !form.rootCauseSummary.trim())
    || (action === "closure" && form.closureReason === "remediated" && !form.recoveryVerifiedAt)
    || (["relate", "merge"].includes(action) && !form.targetIncidentId)
    || (action === "split" && (!form.splitTitle.trim() || form.splitIncidentIds.length === 0));

  return (
    <Drawer
      className="max-w-2xl"
      description={copy[action].description}
      eyebrow="Incident · Case management"
      footer={(
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">
            Case v{current.version} · optimistic concurrency enforced.
          </p>
          <div className="flex gap-2">
            <Button onClick={onClose} variant="outline">Cancel</Button>
            <Button disabled={pending || formIncomplete} onClick={submit}>
              {pending ? <LoaderCircle className="animate-spin" /> : null}
              {copy[action].submit}
            </Button>
          </div>
        </div>
      )}
      level="investigation"
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      open
      title={copy[action].title}
    >
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-xl border border-info/20 bg-info/[0.04] p-3 text-sm">
          <ShieldCheck className="mt-0.5 size-4 text-info" />
          <p>
            Operational case records may reference evidence, but never mutate source telemetry,
            detection evidence, or provider receipts.
          </p>
        </div>
        <IncidentCaseActionFields
          action={action}
          evidenceIds={evidenceIds}
          form={form}
          incident={incident}
          reason={reason}
          relatedIncidents={relatedIncidents}
          setEvidenceIds={setEvidenceIds}
          setForm={setForm}
          setReason={setReason}
          workspace={workspace}
        />
        {error ? (
          <p className="rounded-lg border border-danger/25 bg-danger/[0.05] p-3 text-sm text-danger">
            {error}
          </p>
        ) : null}
      </div>
    </Drawer>
  );
}
