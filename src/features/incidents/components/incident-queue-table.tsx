import { MoreHorizontal } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DataState } from "@/components/ui/data-state";
import { DataTable } from "@/components/ui/data-table";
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
import type { Incident } from "@/types/incident";

type IncidentQueueTableProps = {
  activeIncidentId?: string;
  incidents: Incident[];
  onOpen: (id: string) => void;
  onSelect: (id: string) => void;
  onToggleAll: () => void;
  selectedIds: ReadonlySet<string>;
  emptyState?: { state: DataAvailabilityState; title: string; description: string };
};

export function IncidentQueueTable({
  activeIncidentId,
  incidents,
  onOpen,
  onSelect,
  onToggleAll,
  selectedIds,
  emptyState,
}: IncidentQueueTableProps) {
  const allVisibleSelected =
    incidents.length > 0 && incidents.every((incident) => selectedIds.has(incident.id));

  return (
    <div
      aria-label="Incident operations table"
      className="identity-directory-table incident-operations-table scrollbar-thin hidden overflow-x-auto lg:block"
      role="region"
      tabIndex={0}
    >
      <DataTable<Incident>
        ariaLabel="Incident operations"
        columns={[
          { key: "select", header: <input aria-label="Select visible incidents" checked={allVisibleSelected} className="accent-primary size-3.5" onChange={onToggleAll} type="checkbox" />, mobileLabel: "Select", className: "w-11", cell: (incident) => <input aria-label={`Select ${incident.id}`} checked={selectedIds.has(incident.id)} className="accent-primary size-3.5" onChange={(event) => { event.stopPropagation(); onSelect(incident.id); }} type="checkbox" /> },
          {
            key: "incident",
            header: "Incident",
            className: "min-w-[250px]",
            cell: (incident) => {
              const tactic = tacticLabel[incident.category];
              return (
                <button className="flex w-full min-w-0 gap-3 text-left" onClick={(event) => { event.stopPropagation(); onOpen(incident.id); }} type="button">
                  <span className={cn("mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg border", incident.severity === "critical" ? "border-danger/25 bg-danger/10 text-danger" : "border-warning/25 bg-warning/10 text-warning")}>
                    <IncidentCategoryIcon category={incident.category} className="size-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-primary">{incident.id}</span>
                      <span className="uppercase">{incident.priority}</span>
                    </span>
                    <span className="mt-1 block line-clamp-2 text-sm font-semibold leading-5">{incident.title}</span>
                    <span className="mt-1 block truncate text-sm text-muted-foreground">{incident.department} · {incident.affectedDevices} devices · {incident.affectedUsers} users</span>
                    <span className="sr-only">{tactic.tactic}</span>
                  </span>
                </button>
              );
            },
          },
          { key: "severity", header: "Severity", className: "min-w-[105px]", cell: (incident) => <><IncidentSeverityBadge severity={incident.severity} /><p className="mt-1 text-sm text-muted-foreground">Risk {Math.min(99, incident.confidence)}</p></> },
          { key: "investigation", header: "Investigation", className: "min-w-[175px]", cell: (incident) => { const tactic = tacticLabel[incident.category]; return <div className="incident-stage-cell"><strong>{incidentInvestigationStage(incident)}</strong><span>{tactic.tactic} · {tactic.technique.split(" · ")[0]}</span></div>; } },
          { key: "evidence", header: "Evidence", className: "min-w-[150px]", cell: (incident) => { const evidenceCompleteness = incidentEvidenceCompleteness(incident); return <div className="incident-readiness"><span><b>{incident.evidence.length} sources</b><em>{evidenceCompleteness}%</em></span><i><b style={{ width: `${evidenceCompleteness}%` }} /></i><span>{incident.entities.length} entities · {incident.attackPath.length} path stages</span></div>; } },
          { key: "impact", header: "Business impact", className: "incident-col-impact min-w-[115px]", cell: (incident) => <><p className={cn("text-sm font-semibold", incident.businessImpact === "critical" || incident.businessImpact === "high" ? "text-warning" : incident.businessImpact === "low" ? "text-success" : "text-info")}>{incident.businessImpact}</p><p className="mt-1 text-sm text-muted-foreground">{incident.blastRadius.split(".")[0]}</p></> },
          { key: "response", header: "Response", className: "min-w-[145px]", cell: (incident) => <div className="incident-response-state"><IncidentStatusBadge status={incident.status} /><strong>{incidentApprovalState(incident)}</strong><span>{incidentVerificationState(incident)}</span></div> },
          { key: "assignee", header: "Assignee", className: "incident-col-assignee min-w-[130px]", cell: (incident) => <div className="flex items-center gap-2"><span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary/10 text-sm font-semibold text-primary">{incident.assigneeInitials}</span><span className="truncate text-sm font-medium">{incident.assignee}</span></div> },
          { key: "updated", header: "Updated", className: "incident-col-updated min-w-[105px]", cell: (incident) => <><p className="text-sm font-medium">{incident.updatedAt}</p><p className="mt-1 text-sm text-muted-foreground">{incidentVerificationState(incident)}</p></> },
          { key: "actions", header: <span className="sr-only">Actions</span>, mobileLabel: "Actions", className: "w-12", cell: (incident) => <Button aria-label={`Open ${incident.id}`} onClick={(event) => { event.stopPropagation(); onOpen(incident.id); }} size="icon-sm" variant="ghost"><MoreHorizontal /></Button> },
        ]}
        density="compact"
        emptyState={(
          <DataState
            state={emptyState?.state ?? "no-results"}
            title={emptyState?.title ?? "No incidents match this view"}
            description={emptyState?.description ?? "The incident source is available, but no records match the current queue tab or filters."}
          />
        )}
        getRowKey={(incident) => incident.id}
        hideMobile
        rowAriaSelected={(incident) => activeIncidentId === incident.id}
        rowClassName={(incident) => cn("identity-directory-row incident-table-row", activeIncidentId === incident.id && "identity-directory-row-active")}
        rows={incidents}
        showFieldbar={false}
      />
    </div>
  );
}
