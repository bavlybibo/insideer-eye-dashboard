"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { UnifiedGraphEngine } from "@/components/shared/unified-graph-engine";
import { mapEntityGraph } from "@/features/soc/entity-graph-mapping";
import { DataTable } from "@/components/ui/data-table";
import { Tabs } from "@/components/ui/tabs";
import { IncidentActionDialog } from "@/features/incidents/components/incident-action-dialog";
import { IncidentCaseWorkspacePanel } from "@/features/incidents/components/incident-case-workspace";
import { IncidentEntityDrawer } from "@/features/incidents/components/incident-entity-drawer";
import { IncidentCommandStrip, IncidentStoryline } from "@/features/incidents/components/incident-investigation-room";
import { buildIncidentGraph } from "@/features/incidents/components/incident-workbench-graph";
import {
  IncidentContextRail,
  IncidentQueueRail,
  type RelatedIdentity,
} from "@/features/incidents/components/incident-workbench-rails";
import {
  IncidentAnswerLayer,
  IncidentAttackStory,
  IncidentTimeline,
} from "@/features/incidents/components/incident-signature-sections";
import { IncidentSeverityBadge, IncidentStatusBadge } from "@/features/incidents/components/incident-ui";
import type { IncidentCaseWorkspace } from "@/types/incident-case";
import type { Incident, IncidentAction, IncidentEntity } from "@/types/incident";
import type { SocEntityGraph } from "@/types/soc";

type WorkbenchView = "case" | "story" | "timeline" | "graph" | "events";

const workbenchTabs = [
  { value: "case", label: "Case" },
  { value: "story", label: "Story" },
  { value: "timeline", label: "Timeline" },
  { value: "graph", label: "Graph" },
  { value: "events", label: "Events" },
] as const;

export function IncidentDetailWorkspace({
  incident,
  canManage,
  relatedIncidents = [],
  entityGraph,
  canContactEmployee = false,
  relatedIdentity,
  caseWorkspace,
}: {
  incident: Incident;
  canManage: boolean;
  canContactEmployee?: boolean;
  relatedIdentity?: RelatedIdentity;
  relatedIncidents?: Incident[];
  entityGraph?: SocEntityGraph;
  caseWorkspace?: IncidentCaseWorkspace | null;
}) {
  const [view, setView] = useState<WorkbenchView>("case");
  const [action, setAction] = useState<IncidentAction | null>(null);
  const [entity, setEntity] = useState<IncidentEntity | null>(null);
  const graph = useMemo(
    () => (entityGraph ? mapEntityGraph(entityGraph) : buildIncidentGraph(incident)),
    [entityGraph, incident],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.matches("input, textarea, select, [contenteditable='true']")) return;
      if (event.key.toLowerCase() === "c") {
        setView("case");
        return;
      }
      const shortcuts: Partial<Record<string, WorkbenchView>> = {
        "1": "story",
        "2": "timeline",
        "3": "graph",
        "4": "events",
      };
      const next = shortcuts[event.key];
      if (next) setView(next);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div className="soc-incident-workbench">
      <header className="soc-workbench-header">
        <div className="min-w-0">
          <Link className="soc-workbench-back" href="/incidents">
            <ArrowLeft /> Incident queue
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <IncidentSeverityBadge severity={incident.severity} />
            <IncidentStatusBadge status={incident.status} />
            <span className="soc-workbench-id">{incident.id}</span>
          </div>
          <h1>{incident.title}</h1>
          <p>
            {incident.department} · Owner {incident.assignee} · Updated {incident.updatedAt}
          </p>
        </div>
        <div className="soc-workbench-header-stats">
          <span>
            <b>{incident.evidence.length}</b> evidence
          </span>
          <span>
            <b>{incident.entities.length}</b> entities
          </span>
          <span>
            <b>{incident.responseActions?.length ?? 0}</b> actions
          </span>
          {caseWorkspace ? (
            <span>
              <b>{caseWorkspace.case.phase}</b> case phase
            </span>
          ) : null}
        </div>
      </header>

      <IncidentCommandStrip incident={incident} workspace={caseWorkspace} />

      <div className="soc-workbench-layout">
        <IncidentQueueRail incident={incident} related={relatedIncidents} />

        <main className="soc-workbench-canvas">
          <div className="soc-workbench-tabs">
            <Tabs ariaLabel="Investigation views" items={workbenchTabs} onValueChange={setView} value={view} />
            <span className="soc-workbench-shortcuts">C Case · 1 Story · 2 Timeline · 3 Graph · 4 Events</span>
          </div>
          <div className="soc-workbench-view" role="tabpanel">
            {view === "case" ? (
              <IncidentCaseWorkspacePanel
                canManage={canManage}
                incident={incident}
                relatedIncidents={relatedIncidents}
                workspace={caseWorkspace ?? null}
              />
            ) : null}
            {view === "story" ? (
              <div className="space-y-5">
                <IncidentStoryline incident={incident} workspace={caseWorkspace} />
                <IncidentAnswerLayer incident={incident} />
                <IncidentAttackStory incident={incident} />
              </div>
            ) : null}
            {view === "timeline" ? <IncidentTimeline events={incident.timeline} /> : null}
            {view === "graph" ? (
              <div className="space-y-3">
                <UnifiedGraphEngine
                  className="soc-workbench-graph"
                  description="Observed endpoint relationships plus scoped inventory/exposure evidence; layout never creates relationships."
                  edges={graph.edges}
                  initialLayout="attack_path"
                  nodes={graph.nodes}
                  title="Incident entity & exposure graph"
                />
                {entityGraph ? (
                  <div className="incident-graph-path-summary">
                    <strong>{entityGraph.attackPaths.length} bounded attack path(s)</strong>
                    <span>
                      {entityGraph.summary.explicitCriticalAssets} explicit Tier 0/Tier 1 asset(s) in scope ·{" "}
                      {entityGraph.summary.exposureCandidates} exposure candidate(s)
                    </span>
                    <Link href="/soc/entity-graph">Open full entity graph</Link>
                  </div>
                ) : null}
              </div>
            ) : null}
            {view === "events" ? (
              <div className="soc-event-table-wrap">
                <DataTable<(typeof incident.timeline)[number]>
                  ariaLabel="Incident event evidence"
                  columns={[
                    { key: "time", header: "Time", cell: (item) => item.occurredAt },
                    {
                      key: "event",
                      header: "Event",
                      cell: (item) => (
                        <>
                          <strong className="block">{item.title}</strong>
                          <span className="text-muted-foreground">{item.description}</span>
                        </>
                      ),
                    },
                    { key: "actor", header: "Actor / source", cell: (item) => item.actor },
                    { key: "reference", header: "Technical reference", cell: (item) => <code>{item.id}</code> },
                  ]}
                  density="compact"
                  getRowKey={(item) => item.id}
                  rows={incident.timeline}
                  showFieldbar={false}
                />
              </div>
            ) : null}
          </div>
        </main>

        <IncidentContextRail
          canContactEmployee={canContactEmployee}
          canManage={canManage}
          caseWorkspace={caseWorkspace}
          incident={incident}
          onAction={setAction}
          onEntity={setEntity}
          onOpenCase={() => setView("case")}
          relatedIdentity={relatedIdentity}
        />
      </div>

      <IncidentEntityDrawer
        entity={entity}
        incident={incident}
        onOpenChange={(open) => {
          if (!open) setEntity(null);
        }}
        open={Boolean(entity)}
      />
      {action ? (
        <IncidentActionDialog
          action={action}
          assigneeOptions={incident.availableAssignees ?? ["Unassigned"]}
          incident={incident}
          onClose={() => setAction(null)}
          onComplete={() => setAction(null)}
        />
      ) : null}
    </div>
  );
}
