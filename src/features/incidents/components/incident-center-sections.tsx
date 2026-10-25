"use client";

import {
  ArrowRight,
  HardDrive,
  Network,
  ShieldCheck,
  Sparkles,
  Target,
  UserRound,
  X,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { EvidenceTrail, ObservationDivider, ObservationMark } from "@/components/experience/insideer-eye-system";
import { MotionSwap } from "@/components/experience/motion-primitives";
import { UnifiedGraphEngine, type GraphEdge, type GraphNode } from "@/components/shared/unified-graph-engine";
import { StatusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  IncidentSeverityBadge,
  IncidentStatusBadge,
} from "@/features/incidents/components/incident-ui";
import { cn } from "@/lib/utils";
import type { Incident, IncidentAction, IncidentCategory } from "@/types/incident";

const tacticLabel: Record<IncidentCategory, { tactic: string; technique: string }> = {
  malware: { tactic: "Execution", technique: "T1059 · Command and scripting" },
  "data-protection": { tactic: "Exfiltration", technique: "T1041 · Exfiltration over C2" },
  identity: { tactic: "Privilege Access", technique: "T1078 · Valid accounts" },
  network: { tactic: "Command & Control", technique: "T1071 · Application layer protocol" },
  vulnerability: { tactic: "Initial Access", technique: "T1190 · Exploit public-facing app" },
  policy: { tactic: "Policy Control", technique: "Governed policy enforcement" },
};

export function FilterSelect({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (value: string) => void }) {
  return (
    <label className="sr-only-label">
      <span>{label}</span>
      <select aria-label={label} className="identity-filter-select h-9" onChange={(event) => onChange(event.target.value)} value={value}>
        {options.map((option) => <option key={option} value={option}>{option === "all" ? `All ${label.toLowerCase()}` : option.replaceAll("-", " ")}</option>)}
      </select>
    </label>
  );
}

function hypothesisPresentation(incident: Incident) {
  if (incident.hypothesisSource === "ai") {
    return {
      eyebrow: "Historical inference",
      title: "Stored working hypothesis",
      tone: "ai" as const,
      note: incident.hypothesisHumanReviewRequired === false ? "This stored inference is marked reviewed." : "Human review is required before response execution.",
    };
  }
  if (incident.hypothesisSource === "analyst") {
    return {
      eyebrow: "Analyst confirmed",
      title: "Analyst working hypothesis",
      tone: "info" as const,
      note: "This interpretation was added by an analyst and remains separate from provider-verified evidence.",
    };
  }
  return {
    eyebrow: "Platform correlated",
    title: "Correlation hypothesis",
    tone: "warning" as const,
    note: "Derived from correlated platform observations; validate against the evidence list before containment.",
  };
}

function IncidentStoryline({ incident }: { incident: Incident }) {
  const sourceByEvidenceId = new Map(incident.evidence.map((item) => [item.id, item.source]));
  const items = incident.attackPath.length
    ? incident.attackPath.map((step) => ({
        id: step.id,
        stage: step.type === "entry" ? "Initial observation" : step.type === "target" ? "Affected target" : step.type.replaceAll("_", " "),
        label: step.label,
        detail: step.detail,
        tone: step.state === "blocked" ? "success" as const : step.state === "suspected" ? "warning" as const : "info" as const,
        source: step.source ?? step.evidenceIds?.map((id) => sourceByEvidenceId.get(id)).filter(Boolean).join(", ") ?? incident.source,
        time: step.occurredAt,
        state: step.state === "blocked" ? "verified" as const : step.state === "suspected" ? "inferred" as const : "observed" as const,
      }))
    : incident.timeline.slice(0, 6).map((event) => ({
        id: event.id,
        stage: "Observed event",
        label: event.title,
        detail: event.description,
        tone: event.tone === "danger" ? "critical" as const : event.tone === "warning" ? "warning" as const : event.tone === "success" ? "success" as const : "info" as const,
        source: event.actor,
        time: event.occurredAt,
        state: "observed" as const,
      }));

  return <EvidenceTrail compact description="Evidence and behavior connected in chronological order." items={items} title="Attack storyline" />;
}

function ResponsePlaybook({ incident, canManage, onAction }: { incident: Incident; canManage: boolean; onAction: (action: IncidentAction) => void }) {
  const actionStates = new Set(incident.responseActions?.map((item) => item.state) ?? []);
  const steps = [
    { id: "review", label: "Review", complete: true, detail: `${incident.evidence.length} evidence item${incident.evidence.length === 1 ? "" : "s"} available` },
    { id: "validate", label: "Validate", complete: incident.confidence >= 70, detail: `${incident.confidence}% current confidence` },
    { id: "approve", label: "Approve", complete: actionStates.has("approved") || actionStates.has("sent") || actionStates.has("acknowledged") || actionStates.has("executed") || actionStates.has("verification_pending") || actionStates.has("verified"), detail: incident.recommendations.some((item) => item.requiresApproval) ? "Approval required" : "No approval required" },
    { id: "contain", label: "Contain", complete: incident.status === "contained" || incident.status === "monitoring" || incident.status === "resolved", detail: incident.status.replaceAll("-", " ") },
    { id: "verify", label: "Verify", complete: actionStates.has("verified") || incident.status === "resolved", detail: actionStates.has("verified") ? "Provider verification received" : "Verification pending" },
  ];

  return (
    <section className="ie-response-playbook" aria-labelledby="response-playbook-title">
      <ObservationDivider label="Governed response" trailing={<span>{steps.filter((step) => step.complete).length}/{steps.length} complete</span>} />
      <h3 id="response-playbook-title">Response playbook</h3>
      <ol>
        {steps.map((step, index) => (
          <li className={cn(step.complete && "is-complete")} key={step.id}>
            <span>{String(index + 1).padStart(2, "0")}</span>
            <div><strong>{step.label}</strong><p>{step.detail}</p></div>
            <small>{step.complete ? "Complete" : "Pending"}</small>
          </li>
        ))}
      </ol>
      <div className="ie-response-recommendations">
        {incident.recommendations.map((recommendation) => (
          <article key={recommendation.id}>
            <div>
              <strong>{recommendation.title}</strong>
              <p>{recommendation.description}</p>
              <small>{recommendation.expectedResult} · Expected risk reduction {recommendation.riskReduction} · {recommendation.reversible ? "Reversible" : "Not reversible"}</small>
            </div>
            {canManage ? (
              <Button onClick={() => onAction(recommendation.requiresApproval ? "contain" : "collect-evidence")} size="sm" variant={recommendation.requiresApproval ? "danger" : "outline"}>
                Prepare {recommendation.requiresApproval ? "approval" : "action"}
              </Button>
            ) : <span className="ie-inline-meta">View only</span>}
          </article>
        ))}
      </div>
    </section>
  );
}

export function IncidentDetailPanel({
  incident,
  canManage,
  embedded = false,
  className,
  onClose,
  onAction,
  onNotice,
}: {
  incident: Incident;
  canManage: boolean;
  embedded?: boolean;
  className?: string;
  onClose: () => void;
  onAction: (action: IncidentAction) => void;
  onNotice: (message: string) => void;
}) {
  const [tab, setTab] = useState<"storyline" | "timeline" | "graph" | "entities" | "hypotheses" | "response" | "audit">("storyline");
  const hypothesis = hypothesisPresentation(incident);
  const graph = useMemo(() => buildIncidentGraph(incident), [incident]);
  const entityCounts = useMemo(() => ({
    devices: incident.entities.filter((entity) => entity.type === "device").length || incident.affectedDevices,
    users: incident.entities.filter((entity) => entity.type === "user").length || incident.affectedUsers,
    applications: incident.entities.filter((entity) => entity.type === "application").length,
  }), [incident]);
  const latestAction = incident.responseActions?.at(-1);

  return (
    <aside className={cn("identity-detail-panel incident-detail-panel investigation-panel", embedded && "identity-detail-panel-embedded", className)} aria-label={`${incident.id} investigation details`}>
      <header className="identity-detail-header investigation-header">
        <div className="flex min-w-0 items-start gap-3">
          <ObservationMark compact tone={incident.severity === "critical" ? "critical" : "warning"} />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2"><h2>{incident.id}</h2><IncidentSeverityBadge severity={incident.severity} /><IncidentStatusBadge status={incident.status} /></div>
            <p>{incident.title}</p>
            <small>{incident.department} · Assigned to {incident.assignee} · Updated {incident.updatedAt}</small>
          </div>
        </div>
        <Button aria-label="Close incident details" onClick={onClose} size="icon-sm" variant="ghost"><X /></Button>
      </header>

      <div className="incident-context-strip" aria-label="Current investigation state">
        <span><b>Stage</b>{investigationStage(incident)}</span>
        <span><b>Evidence</b>{evidenceCompleteness(incident)}% complete</span>
        <span><b>Approval</b>{approvalState(incident)}</span>
        <span><b>Verification</b>{latestAction?.state === "verified" || incident.status === "resolved" ? "Verified" : "Pending"}</span>
      </div>

      <nav aria-label="Incident investigation canvas modes" className="identity-detail-tabs investigation-tabs">
        {(["storyline", "timeline", "graph", "entities", "hypotheses", "response", "audit"] as const).map((value) => <button className={cn("identity-detail-tab capitalize", tab === value && "identity-detail-tab-active")} key={value} onClick={() => setTab(value)} type="button">{value}</button>)}
      </nav>

      <div className="identity-detail-body investigation-body">
        <MotionSwap stateKey={tab}>
          {tab === "storyline" ? (
            <>
              <IncidentStoryline incident={incident} />
              <section className="incident-facts">
                <ObservationDivider label="Investigation facts" />
                <dl>
                  <div><dt>Business impact</dt><dd>{incident.businessImpact}</dd></div>
                  <div><dt>Decision needed</dt><dd>{incident.decisionNeeded}</dd></div>
                  <div><dt>Blast radius</dt><dd>{incident.blastRadius}</dd></div>
                  <div><dt>Tactic</dt><dd>{tacticLabel[incident.category].tactic}</dd></div>
                  <div><dt>Technique</dt><dd>{tacticLabel[incident.category].technique}</dd></div>
                  <div><dt>Evidence</dt><dd>{incident.evidence.length} items</dd></div>
                </dl>
              </section>
            </>
          ) : null}

          {tab === "timeline" ? (
            <ol className="incident-canvas-timeline">
              {incident.timeline.map((event) => <li key={event.id}><span className={cn(`is-${event.tone}`)} /><div><strong>{event.title}</strong><p>{event.description}</p><small>{event.actor} · {event.occurredAt}</small></div></li>)}
            </ol>
          ) : null}

          {tab === "graph" ? (
            <UnifiedGraphEngine className="incident-canvas-graph" description="Observed evidence, entities, inferred relationships and response state remain visually separated." edges={graph.edges} nodes={graph.nodes} title="Incident evidence graph" />
          ) : null}

          {tab === "entities" ? (
            <section className="entity-inspector-list">
              <ObservationDivider label="Affected entities" trailing={<span>{incident.entities.length} connected</span>} />
              <div className="entity-counts">
                <span><HardDrive /> <strong>{entityCounts.devices}</strong> devices</span>
                <span><UserRound /> <strong>{entityCounts.users}</strong> users</span>
                <span><Target /> <strong>{entityCounts.applications}</strong> applications</span>
                <span><Network /> <strong>{incident.evidence.length}</strong> evidence</span>
              </div>
              {incident.entities.map((entity) => (
                <article key={entity.id}><span><Target /></span><div><strong>{entity.name}</strong><p>{entity.subtitle}</p><small>{entity.type}</small></div><StatusLabel tone={entity.riskLevel === "critical" ? "danger" : entity.riskLevel === "high" ? "warning" : "neutral"}>{entity.riskLevel}</StatusLabel></article>
              ))}
            </section>
          ) : null}

          {tab === "hypotheses" ? (
            <section className={cn("hypothesis-panel", `is-${hypothesis.tone}`)}>
              <header><span>{<Sparkles />}</span><div><p>{hypothesis.eyebrow}</p><h3>{hypothesis.title}</h3></div></header>
              <p>{incident.rootCauseHypothesis}</p>
              <dl>
                <div><dt>Grounding</dt><dd>{incident.hypothesisGroundedSourceCount ?? incident.evidence.length} source{(incident.hypothesisGroundedSourceCount ?? incident.evidence.length) === 1 ? "" : "s"}</dd></div>
                <div><dt>Confidence</dt><dd>{incident.confidence}%</dd></div>
                <div><dt>Review</dt><dd>{hypothesis.note}</dd></div>
                <div><dt>Origin</dt><dd>{incident.hypothesisSource ?? "platform_correlation"}</dd></div>
              </dl>
              <small>{"The hypothesis remains separate from provider-verified evidence and requires human review before response."}</small>
            </section>
          ) : null}

          {tab === "response" ? <ResponsePlaybook canManage={canManage} incident={incident} onAction={onAction} /> : null}

          {tab === "audit" ? (
            <section className="incident-audit-trail">
              <ObservationDivider label="Action and verification audit" />
              {(incident.responseActions ?? []).length ? incident.responseActions?.flatMap((action) => action.stateHistory.map((entry, index) => <article key={`${action.id}-${index}`}><span className={cn(entry.state === "verified" ? "is-success" : entry.state === "failed" ? "is-danger" : "is-info")} /><div><strong>{entry.state.replaceAll("_", " ")}</strong><p>{entry.detail ?? `${action.type} on ${action.target.id}`}</p><small>{entry.actor} · {entry.source} · {entry.occurredAt}</small></div></article>)) : <p>No response action has entered the provider audit trail.</p>}
            </section>
          ) : null}
        </MotionSwap>

        <div className="investigation-footer-actions">
          {incident.recommendations[0] ? <Button onClick={() => onNotice(`${incident.recommendations[0].title} prepared for human review.`)} size="sm" variant="outline"><ShieldCheck /> Review next action</Button> : null}
          <Button asChild size="sm"><Link href={`/incidents/${incident.id}`}>Open full investigation <ArrowRight /></Link></Button>
        </div>
      </div>
    </aside>
  );
}

function investigationStage(incident: Incident) {
  if (incident.status === "resolved" || incident.status === "false-positive") return "Closed";
  if (incident.status === "contained" || incident.status === "monitoring") return "Verification";
  if (incident.responseActions?.some((action) => ["approved", "sent", "acknowledged", "executed", "verification_pending", "verified"].includes(action.state))) return "Response";
  if (incident.confidence >= 80) return "Validated";
  return "Evidence review";
}

function evidenceCompleteness(incident: Incident) {
  const evidenceWeight = Math.min(60, incident.evidence.length * 12);
  const entityWeight = Math.min(20, incident.entities.length * 4);
  const pathWeight = incident.attackPath.length ? 20 : 0;
  return Math.min(100, evidenceWeight + entityWeight + pathWeight);
}

function approvalState(incident: Incident) {
  const states = incident.responseActions?.map((action) => action.state) ?? [];
  if (states.some((state) => ["approved", "sent", "acknowledged", "executed", "verification_pending", "verified"].includes(state))) return "Approved";
  if (states.some((state) => state === "pending_approval")) return "Awaiting";
  return incident.recommendations.some((item) => item.requiresApproval) ? "Required" : "Not required";
}

function buildIncidentGraph(incident: Incident): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const nodes: GraphNode[] = [
    { id: incident.id, label: incident.id, subtitle: incident.title, entityType: "incident", tone: incident.severity === "critical" ? "danger" : "warning", source: incident.source, technicalId: incident.id, pinned: true },
    ...incident.entities.map((entity) => ({ id: entity.id, label: entity.name, subtitle: entity.subtitle, entityType: entity.type === "domain" ? "network" : entity.type, tone: entity.riskLevel === "critical" ? "danger" : entity.riskLevel === "high" ? "warning" : "info", source: "Incident entity correlation", technicalId: entity.id } as GraphNode)),
    ...incident.evidence.map((evidence) => ({ id: evidence.id, label: evidence.title, subtitle: evidence.type, entityType: evidence.type === "network" ? "network" : evidence.type === "file" ? "file" : "alert", tone: evidence.confidence >= 85 ? "success" : "warning", source: evidence.source, observedAt: evidence.capturedAt, technicalId: evidence.id } as GraphNode)),
    { id: `${incident.id}-hypothesis`, label: incident.hypothesisSource === "ai" ? "Stored inferred hypothesis" : "Working hypothesis", subtitle: incident.rootCauseHypothesis, entityType: incident.hypothesisSource === "ai" ? "ai" : "generic", tone: incident.hypothesisSource === "ai" ? "ai" : "warning", source: incident.hypothesisSource ?? "platform_correlation" },
    ...(incident.responseActions ?? []).map((action) => ({ id: action.id, label: action.type.replaceAll("_", " "), subtitle: action.state.replaceAll("_", " "), entityType: "action", tone: action.state === "verified" ? "success" : action.state === "failed" ? "danger" : "warning", source: action.provider, technicalId: action.id } as GraphNode)),
  ];
  const edges: GraphEdge[] = [
    ...incident.entities.map((entity) => ({ id: `${incident.id}-${entity.id}`, source: incident.id, target: entity.id, label: "affects", origin: "provider", verified: true } as GraphEdge)),
    ...incident.evidence.map((evidence) => ({ id: `${evidence.id}-${incident.id}`, source: evidence.id, target: incident.id, label: "supports", origin: "observed", verified: evidence.confidence >= 85, confidence: evidence.confidence, evidenceSource: evidence.source } as GraphEdge)),
    ...incident.evidence.map((evidence) => ({ id: `${evidence.id}-hypothesis`, source: evidence.id, target: `${incident.id}-hypothesis`, label: "grounds", origin: incident.hypothesisSource === "ai" ? "ai" : "analyst", verified: false, confidence: evidence.confidence } as GraphEdge)),
    ...(incident.responseActions ?? []).map((action) => ({ id: `${incident.id}-${action.id}`, source: incident.id, target: action.id, label: action.state === "verified" ? "verified by" : "response", origin: "provider", verified: action.state === "verified" } as GraphEdge)),
  ];
  return { nodes, edges };
}

export function IncidentQueueTabs({
  active,
  counts,
  onChange,
}: {
  active: "open" | "critical" | "assigned" | "contained" | "all";
  counts: { open: number; critical: number; assigned: number; contained: number; all: number };
  onChange: (value: "open" | "critical" | "assigned" | "contained" | "all") => void;
}) {
  return (
    <nav aria-label="Incident queue views" className="identity-view-tabs incident-queue-tabs">
      {([
        ["open", "Open", counts.open],
        ["critical", "Critical", counts.critical],
        ["assigned", "Assigned", counts.assigned],
        ["contained", "Contained", counts.contained],
        ["all", "All", counts.all],
      ] as const).map(([value, label, count]) => (
        <button className={cn("identity-view-tab", active === value && "identity-view-tab-active")} key={value} onClick={() => onChange(value)} type="button">
          {label} <span>{count}</span>
        </button>
      ))}
    </nav>
  );
}

export function IncidentPreparedNotice({ message }: { message: string }) {
  if (!message) return null;
  return <div className="enterprise-notice" role="status"><span><ShieldCheck /></span><div><strong>Operation prepared</strong><p>{message}</p></div></div>;
}
