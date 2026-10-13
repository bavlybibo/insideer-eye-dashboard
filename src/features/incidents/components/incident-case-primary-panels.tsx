"use client";

import { Bookmark, Clock3 } from "lucide-react";

import { DataState } from "@/components/ui/data-state";
import { StatusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { IncidentCaseWorkspace } from "@/types/incident-case";
import type { Incident } from "@/types/incident";

function formatTimestamp(value: string) {
  return new Date(value).toLocaleString();
}

export function DecisionRegister({ workspace }: { workspace: IncidentCaseWorkspace }) {
  return (
    <section className="rounded-2xl border border-border/70 bg-card/35 p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="soc-compact-eyebrow">Decision register</p>
          <h3 className="mt-1 text-lg font-semibold">Who · What · Why · Evidence · When</h3>
        </div>
        <StatusLabel tone="info">{workspace.decisions.length}</StatusLabel>
      </div>
      <div className="mt-4 divide-y divide-border/60 border-y border-border/60">
        {workspace.decisions.map((item) => (
          <article className="py-3" key={item.id}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-sm">{item.what}</strong>
              <StatusLabel tone="neutral">{item.decisionType}</StatusLabel>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">{item.why}</p>
            <p className="mt-2 text-xs text-muted-foreground">
              {item.actorLabel} · {formatTimestamp(item.occurredAt)} · evidence {item.evidenceIds.join(", ")}
            </p>
            {item.responseActionIds.length ? (
              <p className="mt-1 text-xs text-muted-foreground">
                Response references: {item.responseActionIds.join(", ")}
              </p>
            ) : null}
          </article>
        ))}
        {!workspace.decisions.length ? (
          <DataState
            description="Record the first evidence-bound decision before high-impact response or case completion."
            state="observed-zero"
            title="No accountable decisions recorded"
          />
        ) : null}
      </div>
    </section>
  );
}

export function CaseActivityTrail({ workspace }: { workspace: IncidentCaseWorkspace }) {
  return (
    <section className="rounded-2xl border border-border/70 bg-card/35 p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="soc-compact-eyebrow">Case chronology</p>
          <h3 className="mt-1 text-lg font-semibold">Activity trail</h3>
        </div>
        <Clock3 className="size-4 text-muted-foreground" />
      </div>
      <ol className="mt-4 space-y-3">
        {workspace.activity.slice(0, 30).map((item) => (
          <li className="grid grid-cols-[0.75rem_minmax(0,1fr)] gap-3" key={item.id}>
            <span className="mt-1.5 size-2 rounded-full bg-info" />
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="text-sm">{item.what}</strong>
                <time className="text-xs text-muted-foreground">{formatTimestamp(item.occurredAt)}</time>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">{item.why}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {item.actorLabel} · {item.eventType}
              </p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function EvidenceBookmarkPanel({
  incident,
  bookmarks,
  canManage,
  pending,
  onToggle,
}: {
  incident: Incident;
  bookmarks: Set<string>;
  canManage: boolean;
  pending: string;
  onToggle: (evidenceId: string) => void;
}) {
  return (
    <section className="rounded-2xl border border-border/70 bg-card/35 p-4">
      <div className="flex items-center gap-2">
        <Bookmark className="size-4" />
        <div>
          <p className="soc-compact-eyebrow">Evidence curation</p>
          <h3 className="mt-1 text-lg font-semibold">Bookmarked evidence</h3>
        </div>
      </div>
      <div className="mt-4 grid gap-2">
        {incident.evidence.map((item) => {
          const active = bookmarks.has(item.id);
          return (
            <div
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/65 p-3"
              key={item.id}
            >
              <div>
                <strong className="text-sm">{item.title}</strong>
                <p className="text-xs text-muted-foreground">{item.id} · {item.source}</p>
              </div>
              <Button
                disabled={!canManage || pending === `bookmark-${item.id}`}
                onClick={() => onToggle(item.id)}
                size="sm"
                variant={active ? "primary" : "outline"}
              >
                <Bookmark /> {active ? "Bookmarked" : "Bookmark"}
              </Button>
            </div>
          );
        })}
        {!incident.evidence.length ? (
          <DataState
            description="Collect source evidence before bookmarking or recording evidence-bound decisions."
            state="observed-zero"
            title="No incident evidence available"
          />
        ) : null}
      </div>
    </section>
  );
}
