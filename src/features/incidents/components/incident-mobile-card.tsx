"use client";

import { MoreHorizontal } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DataState } from "@/components/ui/data-state";
import type { DataAvailabilityState } from "@/types/data-availability";
import { tacticLabel } from "@/features/incidents/components/incident-center-config";
import {
  incidentApprovalState,
  incidentEvidenceCompleteness,
  incidentInvestigationStage,
  incidentVerificationState,
} from "@/features/incidents/components/incident-center-metrics";
import {
  IncidentCategoryIcon,
  IncidentSeverityBadge,
  IncidentStatusBadge,
} from "@/features/incidents/components/incident-ui";
import { cn } from "@/lib/utils";
import type { Incident, IncidentCategory } from "@/types/incident";


export function IncidentMobileCards({
  incidents,
  activeIncidentId,
  selectedIds,
  onOpen,
  onSelect,
  emptyState,
}: {
  incidents: Incident[];
  activeIncidentId?: string;
  selectedIds: Set<string>;
  onOpen: (incidentId: string) => void;
  onSelect: (incidentId: string) => void;
  emptyState?: { state: DataAvailabilityState; title: string; description: string };
}) {
  return (
    <div className="grid gap-3 p-3 lg:hidden" role="list" aria-label="Incident operations cards">
      {!incidents.length ? <DataState state={emptyState?.state ?? "no-results"} title={emptyState?.title ?? "No incidents match this view"} description={emptyState?.description ?? "The incident source returned no records for this view."} /> : null}
      {incidents.map((incident) => (
        <IncidentMobileCard
          active={activeIncidentId === incident.id}
          incident={incident}
          key={`mobile-${incident.id}`}
          onOpen={() => onOpen(incident.id)}
          onSelect={() => onSelect(incident.id)}
          selected={selectedIds.has(incident.id)}
        />
      ))}
    </div>
  );
}

export function IncidentMobileCard({
  incident,
  active,
  selected,
  onSelect,
  onOpen,
}: {
  incident: Incident;
  active: boolean;
  selected: boolean;
  onSelect: () => void;
  onOpen: () => void;
}) {
  const tactic = tacticLabel[incident.category as IncidentCategory];

  return (
    <article
      className={cn("data-table-mobile-card", active && "ring-2 ring-primary/35")}
      role="listitem"
    >
      <div className="flex items-start gap-3">
        <input
          aria-label={`Select ${incident.id}`}
          checked={selected}
          className="mt-2 size-4 accent-primary"
          onChange={onSelect}
          type="checkbox"
        />
        <button className="flex min-w-0 flex-1 gap-3 text-left" onClick={onOpen} type="button">
          <span
            className={cn(
              "grid size-10 shrink-0 place-items-center rounded-xl border",
              incident.severity === "critical"
                ? "border-danger/25 bg-danger/10 text-danger"
                : "border-warning/25 bg-warning/10 text-warning",
            )}
          >
            <IncidentCategoryIcon category={incident.category} className="size-5" />
          </span>
          <span className="min-w-0">
            <span className="text-xs font-semibold text-primary">
              {incident.id} · {incident.priority.toUpperCase()}
            </span>
            <span className="mt-1 block text-sm font-semibold leading-5">{incident.title}</span>
            <span className="mt-1 block text-xs text-muted-foreground">
              {incident.department} · {incident.affectedDevices} devices · {incident.affectedUsers} users
            </span>
          </span>
        </button>
        <IncidentSeverityBadge severity={incident.severity} />
      </div>

      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
        <Fact label="Investigation" value={`${incidentInvestigationStage(incident)} · ${tactic.tactic}`} />
        <Fact
          label="Evidence"
          value={`${incident.evidence.length} sources · ${incidentEvidenceCompleteness(incident)}% complete · ${incident.entities.length} entities`}
        />
        <Fact
          label="Business impact"
          value={`${incident.businessImpact} · ${incident.blastRadius.split(".")[0]}`}
          capitalize
        />
        <div>
          <dt className="text-xs font-medium text-muted-foreground">Response</dt>
          <dd className="mt-1 flex flex-wrap items-center gap-2">
            <IncidentStatusBadge status={incident.status} />
            <span>{incidentApprovalState(incident)} · {incidentVerificationState(incident)}</span>
          </dd>
        </div>
        <Fact label="Assignee" value={incident.assignee} />
        <Fact label="Updated" value={incident.updatedAt} />
      </dl>

      <div className="mt-4 flex justify-end border-t border-border/60 pt-3">
        <Button onClick={onOpen} size="sm">
          <MoreHorizontal /> Open investigation
        </Button>
      </div>
    </article>
  );
}

function Fact({ label, value, capitalize = false }: { label: string; value: string; capitalize?: boolean }) {
  return (
    <div>
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className={cn("mt-1", capitalize && "capitalize")}>{value}</dd>
    </div>
  );
}
