"use client";

import { AlertTriangle, LoaderCircle, ShieldCheck } from "lucide-react";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { requestIncidentAction } from "@/services/incident-actions.service";
import type { Incident, IncidentAction } from "@/types/incident";

const actionCopy: Record<
  IncidentAction,
  { title: string; description: string; confirm: string; danger?: boolean; governance: string }
> = {
  assign: {
    title: "Assign incident",
    description: "Choose an investigation owner and prepare an audit event.",
    confirm: "Assign incident",
    governance: "Incident lifecycle write · audited",
  },
  "start-investigation": {
    title: "Start investigation",
    description: "Move the incident into investigation and establish ownership.",
    confirm: "Start investigation",
    governance: "Incident lifecycle write · audited",
  },
  contain: {
    title: "Contain incident",
    description: "Mark immediate containment as initiated and record the operational decision.",
    confirm: "Contain incident",
    danger: true,
    governance: "Governed containment request · approval policy may apply",
  },
  monitor: {
    title: "Move to monitoring",
    description: "Keep the case open while watching for recurring indicators.",
    confirm: "Start monitoring",
    governance: "Incident lifecycle write · audited",
  },
  resolve: {
    title: "Resolve incident",
    description:
      "Close only after every response is verified, rolled back or rejected and the checked postcondition is documented.",
    confirm: "Resolve incident",
    governance: "Verified case lifecycle write · audited",
  },
  "false-positive": {
    title: "Mark false positive",
    description: "Close this case as benign and preserve the explanation for tuning.",
    confirm: "Mark false positive",
    governance: "Incident lifecycle write · tuning evidence retained",
  },
  "isolate-devices": {
    title: "Request affected-device isolation",
    description: "Prepare isolation for affected endpoints while preserving the management channel.",
    confirm: "Prepare isolation",
    danger: true,
    governance: "High-impact endpoint action · RBAC, policy and approval gates remain authoritative",
  },
  "revoke-sessions": {
    title: "Request active-session revocation",
    description: "Prepare session invalidation for affected identities and require re-authentication.",
    confirm: "Prepare revocation",
    danger: true,
    governance: "High-impact identity action · provider and approval gates remain authoritative",
  },
  "collect-evidence": {
    title: "Collect investigation evidence",
    description: "Request bounded telemetry, process metadata and network evidence from affected assets.",
    confirm: "Collect evidence",
    governance: "Authenticated bounded evidence collection · command result audited",
  },
};

export function IncidentActionDialog({
  incident,
  action,
  assigneeOptions,
  onClose,
  onComplete,
}: {
  incident: Incident;
  action: IncidentAction;
  assigneeOptions?: string[];
  onClose: () => void;
  onComplete: (message: string) => void;
}) {
  const availableAssignees = useMemo(() => {
    const options = assigneeOptions ?? incident.availableAssignees ?? [];
    if (incident.assignee !== "Unassigned" && !options.includes(incident.assignee)) {
      return [incident.assignee, ...options];
    }
    return options;
  }, [assigneeOptions, incident.assignee, incident.availableAssignees]);
  const [pending, setPending] = useState(false);
  const [assignee, setAssignee] = useState(() =>
    incident.assignee === "Unassigned" ? (availableAssignees[0] ?? "") : incident.assignee,
  );
  const [note, setNote] = useState("");
  const copy = actionCopy[action];
  const needsAssignee = action === "assign" || action === "start-investigation";
  const resolutionNoteIncomplete = action === "resolve" && note.trim().length < 20;

  async function submit() {
    setPending(true);
    try {
      const result = await requestIncidentAction({
        action,
        incidentId: incident.id,
        note,
        assignee: needsAssignee ? assignee : undefined,
      });
      onComplete(result.message);
      onClose();
    } finally {
      setPending(false);
    }
  }

  return (
    <Drawer
      className="incident-response-drawer max-w-xl"
      description={copy.description}
      eyebrow="Incident · Governed action"
      footer={
        <div className="flex items-center justify-between gap-3">
          <p className="max-w-sm text-xs leading-5 text-muted-foreground">
            Submitting records the decision and preserves the existing policy/provider safety gates.
          </p>
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant={copy.danger ? "danger" : "primary"}
              onClick={submit}
              disabled={pending || (needsAssignee && !assignee) || resolutionNoteIncomplete}
            >
              {pending ? <LoaderCircle className="animate-spin" /> : null}
              {copy.confirm}
            </Button>
          </div>
        </div>
      }
      level="investigation"
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      open
      title={copy.title}
    >
      <div className="space-y-5">
        <section className="incident-response-scope" aria-label="Action scope">
          <div>
            <span>Incident</span>
            <strong>{incident.id}</strong>
          </div>
          <div>
            <span>Devices</span>
            <strong>{incident.affectedDevices}</strong>
          </div>
          <div>
            <span>Users</span>
            <strong>{incident.affectedUsers}</strong>
          </div>
          <div>
            <span>Severity</span>
            <strong className="capitalize">{incident.severity}</strong>
          </div>
        </section>

        <section className="rounded-xl border border-border/70 bg-secondary/20 p-4">
          <p className="text-sm font-semibold">{incident.title}</p>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">{incident.summary}</p>
        </section>

        <section className={copy.danger ? "incident-governance-note is-danger" : "incident-governance-note"}>
          {copy.danger ? <AlertTriangle className="size-4" /> : <ShieldCheck className="size-4" />}
          <div>
            <strong>Governance boundary</strong>
            <p>{copy.governance}</p>
          </div>
        </section>

        {needsAssignee ? (
          <label className="block text-sm font-medium">
            Assignee
            <select
              value={assignee}
              onChange={(event) => setAssignee(event.target.value)}
              className="mt-2 h-10 w-full rounded-lg ie-outline bg-background px-3 text-sm"
              disabled={availableAssignees.length === 0}
            >
              {availableAssignees.length === 0 ? (
                <option value="">No eligible assignees available</option>
              ) : (
                availableAssignees.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))
              )}
            </select>
          </label>
        ) : null}

        <label className="block text-sm font-medium">
          {action === "resolve" ? "Verification note" : "Decision note"}
          <textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Reason, ticket, approval or investigation context…"
            className="mt-2 min-h-28 w-full resize-y rounded-lg ie-outline bg-background p-3 text-sm outline-none focus:ring-2 focus:ring-primary/35"
          />
        </label>
        {action === "resolve" ? (
          <p className="text-xs text-muted-foreground">
            Record the postcondition checked. Resolution stays blocked while any response awaits verification or failed.
          </p>
        ) : null}

        <dl className="soc-workbench-facts rounded-xl border border-border/65 bg-card/35 p-4">
          <div>
            <dt>Business impact</dt>
            <dd className="capitalize">{incident.businessImpact}</dd>
          </div>
          <div>
            <dt>Current owner</dt>
            <dd>{incident.assignee}</dd>
          </div>
          <div>
            <dt>Decision needed</dt>
            <dd>{incident.decisionNeeded}</dd>
          </div>
          <div>
            <dt>Existing response records</dt>
            <dd>{incident.responseActions?.length ?? 0}</dd>
          </div>
        </dl>
      </div>
    </Drawer>
  );
}
