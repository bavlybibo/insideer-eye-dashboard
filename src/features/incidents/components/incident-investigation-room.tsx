"use client";

import { CheckCircle2, CircleDashed, Eye, FileCheck2, Gavel, Radar, Scale, ShieldAlert, Zap } from "lucide-react";
import { useMemo, useState, type KeyboardEvent } from "react";

import { DecisionStrip, TruthBar } from "@/components/experience/security-truth";
import { StatusLabel } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { IncidentCaseWorkspace } from "@/types/incident-case";
import type { Incident } from "@/types/incident";

type StoryKind = "observation" | "evidence" | "decision" | "response" | "verified_outcome";
type StoryNode = {
  id: string;
  kind: StoryKind;
  title: string;
  detail: string;
  actor: string;
  occurredAt: string;
  references: string[];
};

const storyOrder: Record<StoryKind, number> = {
  observation: 0,
  evidence: 1,
  decision: 2,
  response: 3,
  verified_outcome: 4,
};

const storyIcons = {
  observation: Radar,
  evidence: FileCheck2,
  decision: Gavel,
  response: Zap,
  verified_outcome: Eye,
};

export function buildIncidentStoryline(incident: Incident, workspace?: IncidentCaseWorkspace | null): StoryNode[] {
  const nodes: StoryNode[] = [
    ...incident.timeline.map((event) => ({
      id: `event:${event.id}`,
      kind: "observation" as const,
      title: event.title,
      detail: event.description,
      actor: event.actor,
      occurredAt: event.occurredAt,
      references: [event.id],
    })),
    ...incident.evidence.map((evidence) => ({
      id: `evidence:${evidence.id}`,
      kind: "evidence" as const,
      title: evidence.title,
      detail: evidence.summary,
      actor: evidence.source,
      occurredAt: evidence.capturedAt,
      references: [evidence.id],
    })),
    ...(workspace?.decisions.map((decision) => ({
      id: `decision:${decision.id}`,
      kind: "decision" as const,
      title: decision.what,
      detail: decision.why,
      actor: decision.actorLabel,
      occurredAt: decision.occurredAt,
      references: [...decision.evidenceIds, ...decision.responseActionIds],
    })) ?? []),
    ...(incident.responseActions?.flatMap((action) =>
      action.stateHistory.map((entry) => ({
        id: `response:${action.id}:${entry.state}:${entry.occurredAt}`,
        kind: entry.state === "verified" ? ("verified_outcome" as const) : ("response" as const),
        title: `${action.type.replaceAll("_", " ")} · ${entry.state.replaceAll("_", " ")}`,
        detail: entry.detail ?? action.reason,
        actor: entry.actor,
        occurredAt: entry.occurredAt,
        references: entry.state === "verified" ? action.verificationEvidenceIds : [action.id],
      })),
    ) ?? []),
  ];
  return nodes.sort(
    (left, right) =>
      left.occurredAt.localeCompare(right.occurredAt) ||
      storyOrder[left.kind] - storyOrder[right.kind] ||
      left.id.localeCompare(right.id),
  );
}

export function IncidentCommandStrip({
  incident,
  workspace,
}: {
  incident: Incident;
  workspace?: IncidentCaseWorkspace | null;
}) {
  const latestAction = incident.responseActions?.at(-1);
  const caseClosed = workspace?.case.state === "closed";
  const evidenceState =
    incident.evidence.length === 0 ? "unavailable" : incident.confidence >= 80 ? "verified" : "warning";
  return (
    <div className="incident-room-command">
      <TruthBar
        label="Incident command truth"
        items={[
          {
            label: "Severity",
            value: incident.severity,
            state: incident.severity === "critical" ? "danger" : "warning",
          },
          {
            label: "Lifecycle",
            value: workspace?.case.phase ?? incident.status,
            state: workspace ? "info" : "warning",
          },
          {
            label: "SLA",
            value: workspace?.sla.state.replaceAll("_", " ") ?? "Unavailable",
            state:
              workspace?.sla.state === "breached"
                ? "danger"
                : workspace?.sla.state === "at_risk"
                  ? "warning"
                  : workspace
                    ? "verified"
                    : "unavailable",
          },
          { label: "Owner", value: incident.assignee || "Unassigned", state: incident.assignee ? "info" : "warning" },
          {
            label: "Evidence",
            value: `${incident.evidence.length} linked · ${incident.confidence}%`,
            state: evidenceState,
          },
          {
            label: "Containment",
            value: workspace?.case.containmentState.replaceAll("_", " ") ?? incident.status,
            state: workspace?.case.containmentState === "verified" ? "verified" : "warning",
          },
          { label: "Last change", value: incident.updatedAt, state: "info" },
        ]}
      />
      <DecisionStrip
        label={caseClosed ? "Case completed" : "Decision pending"}
        title={
          caseClosed
            ? `Closed as ${workspace.case.closureReason?.replaceAll("_", " ") ?? "resolved"} · ${workspace.case.classification?.replaceAll("_", " ") ?? "classification unavailable"}`
            : incident.decisionNeeded
        }
        description={
          caseClosed
            ? "The evidence-bound case record is closed. Source evidence and provider receipts remain unchanged."
            : `Latest governed response: ${latestAction?.state.replaceAll("_", " ") ?? "no response recorded"}. Case and response transitions remain server-authoritative.`
        }
        tone={caseClosed ? "verified" : incident.severity === "critical" ? "danger" : "warning"}
      />
    </div>
  );
}

export function IncidentStoryline({
  incident,
  workspace,
}: {
  incident: Incident;
  workspace?: IncidentCaseWorkspace | null;
}) {
  const nodes = useMemo(() => buildIncidentStoryline(incident, workspace), [incident, workspace]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const selected = nodes[selectedIndex] ?? nodes[0];

  function move(event: KeyboardEvent<HTMLOListElement>) {
    if (!nodes.length || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(event.key))
      return;
    event.preventDefault();
    if (event.key === "Home") setSelectedIndex(0);
    else if (event.key === "End") setSelectedIndex(nodes.length - 1);
    else
      setSelectedIndex((current) =>
        event.key === "ArrowRight" || event.key === "ArrowDown"
          ? Math.min(nodes.length - 1, current + 1)
          : Math.max(0, current - 1),
      );
  }

  return (
    <section aria-labelledby="incident-storyline-title" className="incident-storyline" data-testid="incident-storyline">
      <header>
        <div>
          <span>Incident signature</span>
          <h2 id="incident-storyline-title">Incident storyline</h2>
          <p>
            Recorded sequence across observations, evidence, decisions, responses, and verified outcomes. Order does not
            imply causality.
          </p>
        </div>
        <StatusLabel tone={nodes.length ? "info" : "neutral"}>{nodes.length} recorded nodes</StatusLabel>
      </header>
      {nodes.length ? (
        <div className="incident-storyline-layout">
          <ol aria-label="Incident storyline nodes" onKeyDown={move}>
            {nodes.map((node, index) => {
              const Icon = storyIcons[node.kind];
              return (
                <li key={node.id}>
                  <button
                    aria-current={index === selectedIndex ? "step" : undefined}
                    className={cn(index === selectedIndex && "is-active")}
                    onClick={() => setSelectedIndex(index)}
                    type="button"
                  >
                    <span data-kind={node.kind}>
                      <Icon /> {node.kind.replaceAll("_", " ")}
                    </span>
                    <strong>{node.title}</strong>
                    <time>{node.occurredAt}</time>
                  </button>
                </li>
              );
            })}
          </ol>
          {selected ? (
            <article aria-live="polite">
              <span>
                {(() => {
                  const Icon = storyIcons[selected.kind];
                  return (
                    <>
                      <Icon /> {selected.kind.replaceAll("_", " ")}
                    </>
                  );
                })()}
              </span>
              <h3>{selected.title}</h3>
              <p>{selected.detail}</p>
              <dl>
                <div>
                  <dt>Actor or source</dt>
                  <dd>{selected.actor}</dd>
                </div>
                <div>
                  <dt>Recorded</dt>
                  <dd>{selected.occurredAt}</dd>
                </div>
                <div>
                  <dt>References</dt>
                  <dd>{selected.references.length ? selected.references.join(", ") : "No explicit reference"}</dd>
                </div>
              </dl>
            </article>
          ) : null}
        </div>
      ) : (
        <p className="incident-storyline-empty">
          No recorded storyline nodes are available. This is not a claim that no activity occurred.
        </p>
      )}
    </section>
  );
}

export function IncidentClosureReadiness({
  incident,
  workspace,
}: {
  incident: Incident;
  workspace?: IncidentCaseWorkspace | null;
}) {
  const responseActions = incident.responseActions ?? [];
  const openActions =
    responseActions.filter((action) => !["verified", "failed", "rolled_back"].includes(action.state));
  const nonRemediatedClosure = Boolean(
    workspace?.case.state === "closed" && workspace.case.closureReason && workspace.case.closureReason !== "remediated",
  );
  const containmentNotRequired = nonRemediatedClosure && workspace?.case.containmentState === "none";
  const responseNotRequired = nonRemediatedClosure && responseActions.length === 0;
  const checks = [
    {
      label: "Evidence attached",
      pass: incident.evidence.length > 0,
      detail: `${incident.evidence.length} linked record(s)`,
    },
    {
      label: "Root cause recorded",
      pass: Boolean(workspace?.case.rootCauseSummary && workspace.case.rootCauseCategory !== "unknown"),
      detail: workspace?.case.rootCauseCategory ?? "Not recorded",
    },
    {
      label: "Containment verified",
      pass: workspace?.case.containmentState === "verified" || containmentNotRequired,
      detail: containmentNotRequired
        ? "Not required for this disposition"
        : workspace?.case.containmentState.replaceAll("_", " ") ?? "Case unavailable",
    },
    {
      label: "Response verified",
      pass: responseActions.some((action) => action.state === "verified") || responseNotRequired,
      detail: responseNotRequired ? "No response action required" : `${responseActions.length} response action(s)`,
    },
    {
      label: "Open actions resolved",
      pass: openActions.length === 0,
      detail: `${openActions.length} non-terminal action(s)`,
    },
    {
      label: "Resolution rationale stored",
      pass: Boolean(workspace?.case.closureReason),
      detail: workspace?.case.closureReason?.replaceAll("_", " ") ?? "Required at closure",
    },
  ];
  const ready = checks.every((check) => check.pass);
  return (
    <section className="incident-closure-readiness" data-testid="incident-closure-readiness">
      <header>
        <span>
          <Scale /> Closure readiness
        </span>
        <StatusLabel tone={ready ? "success" : "warning"}>{ready ? "Evidence aligned" : "Not ready"}</StatusLabel>
      </header>
      <ul>
        {checks.map((check) => (
          <li key={check.label} data-state={check.pass ? "pass" : "pending"}>
            {check.pass ? <CheckCircle2 /> : <CircleDashed />}
            <span>
              <strong>{check.label}</strong>
              <small>{check.detail}</small>
            </span>
          </li>
        ))}
      </ul>
      <p>
        <ShieldAlert /> This summary never enables closure. The versioned server-side case action remains authoritative.
      </p>
    </section>
  );
}
