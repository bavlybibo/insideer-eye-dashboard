import {
  AlertTriangle,
  CheckCircle2,
  CircleDashed,
  Clock3,
} from "lucide-react";

import { TextMetadata, TextSecondary } from "@/components/experience/typography";
import { DataState } from "@/components/ui/data-state";
import { cn } from "@/lib/utils";
import type { IncidentResponseAction, IncidentTimelineEvent } from "@/types/incident";

export function IncidentTimeline({ events }: { events: IncidentTimelineEvent[] }) {
  return (
    <section aria-labelledby="incident-timeline-title" className="soc-incident-timeline" id="audit">
      <header className="soc-timeline-header">
        <div>
          <p className="soc-compact-eyebrow">Investigation chronology</p>
          <h2 id="incident-timeline-title">Timeline</h2>
        </div>
        <TextMetadata>{events.length} observed or recorded events</TextMetadata>
      </header>
      <TextSecondary className="soc-timeline-description">Observed events, detections, analyst actions and provider results remain distinct and chronological.</TextSecondary>
      <ol className="soc-timeline-list">
        {events.map((event, index) => (
          <li key={event.id} className="soc-timeline-row">
            <div className="soc-timeline-time">
              <time>{event.occurredAt}</time>
              <span>{index === 0 ? "Start" : `+${index}`}</span>
            </div>
            <div className="soc-timeline-track" aria-hidden="true">
              <span className={cn("soc-timeline-dot", `is-${event.tone}`)} />
              {index < events.length - 1 ? <span className="soc-timeline-line" /> : null}
            </div>
            <article className="soc-timeline-event">
              <div>
                <h3>{event.title}</h3>
                <span className={cn("soc-timeline-tone", `is-${event.tone}`)}>{event.tone}</span>
              </div>
              <p>{event.description}</p>
              <small>Actor or source: {event.actor}</small>
            </article>
          </li>
        ))}
      </ol>
      {!events.length ? <div className="soc-empty-table"><DataState compact state="not-collected" title="Timeline evidence not collected" description="No timeline evidence is available for this incident." /></div> : null}
    </section>
  );
}

export function ResponseLifecycle({ action }: { action?: IncidentResponseAction }) {
  const stages = [
    "draft",
    "requested",
    "pending_approval",
    "approved",
    "sent",
    "acknowledged",
    "executed",
    "verification_pending",
    "verified",
    "failed",
    "rolled_back",
  ] as const;
  const historyByState = new Map(action?.stateHistory.map((entry) => [entry.state, entry]) ?? []);

  return (
    <div aria-label="Response lifecycle">
      {action ? (
        <div className="mb-3 rounded-lg ie-outline bg-muted/22 px-3 py-2.5">
          <TextMetadata>Active action</TextMetadata>
          <p className="mt-1 text-sm font-semibold capitalize">{action.type.replaceAll("_", " ")}</p>
          <TextMetadata className="mt-1 block">Target: {action.target.type} · {action.target.id}</TextMetadata>
        </div>
      ) : (
        <DataState className="mb-3" compact state="observed-zero" title="0 response actions" description="The incident workspace contains zero response actions." />
      )}
      <ol className="space-y-2">
        {stages.map((stage) => {
          const history = historyByState.get(stage);
          const current = Boolean(action) && action?.state === stage;
          const reached = Boolean(history);
          const terminalFailure = stage === "failed" || stage === "rolled_back";
          return (
            <li key={stage} className={cn("rounded-lg px-3 py-2 text-sm", current ? terminalFailure ? "bg-danger/8 text-foreground" : stage === "verified" ? "bg-success/10 text-foreground" : "bg-info/8 text-foreground" : "text-muted-foreground")}>
              <div className="flex items-start gap-3">
                {current ? (
                  stage === "verified" ? <CheckCircle2 className="mt-0.5 size-4 text-success" /> : terminalFailure ? <AlertTriangle className="mt-0.5 size-4 text-danger" /> : <CircleDashed className="mt-0.5 size-4 text-info" />
                ) : reached ? (
                  <CheckCircle2 className="mt-0.5 size-4 text-muted-foreground" />
                ) : (
                  <span className="mt-0.5 size-4 rounded-full ie-outline" />
                )}
                <div className="min-w-0">
                  <span className={cn("capitalize", current && "font-semibold")}>{stage.replaceAll("_", " ")}</span>
                  {history ? <TextMetadata className="mt-0.5 block">{history.occurredAt} · {history.actor}{history.detail ? ` · ${history.detail}` : ""}</TextMetadata> : null}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      <TextMetadata className="mt-3 block">Only a stored, tenant-scoped evidence record may move an action into Verified.</TextMetadata>
      {action?.acknowledgement ? <TextMetadata className="mt-2 block">Provider acknowledgement: {action.acknowledgement}</TextMetadata> : null}
      {action?.executionResult ? <TextMetadata className="mt-2 block">Execution result: {action.executionResult}</TextMetadata> : null}
      {action?.failureReason ? <TextMetadata className="mt-2 block text-danger">Failure: {action.failureReason}</TextMetadata> : null}
      {action?.rollbackInformation ? <TextMetadata className="mt-2 block text-warning">Rollback: {action.rollbackInformation}</TextMetadata> : null}
      {action?.verificationEvidenceIds.length ? <TextMetadata className="mt-2 block text-success">Verification evidence: {action.verificationEvidenceIds.join(", ")}</TextMetadata> : null}
    </div>
  );
}

