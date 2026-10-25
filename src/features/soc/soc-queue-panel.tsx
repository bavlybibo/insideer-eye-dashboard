import Link from "next/link";
import { ExternalLink } from "lucide-react";

import { StatusLabel } from "@/components/ui/badge";
import { DataState } from "@/components/ui/data-state";
import type { IncidentCenterData } from "@/types/incident";
import type { OperationalAlertCenterData } from "@/types/operational-alert";

export function SocQueuePanel({
  detections,
  incidents,
}: {
  detections: OperationalAlertCenterData;
  incidents: IncidentCenterData;
}) {
  return (
    <div className="grid gap-5 xl:grid-cols-2">
      <section className="overflow-hidden rounded-2xl border border-border/70 bg-card/58">
        <div className="flex items-center justify-between border-b border-border/60 px-5 py-4">
          <div>
            <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground">Detection queue</p>
            <h2 className="mt-1 text-sm font-semibold">Analyst triage</h2>
          </div>
          <Link className="text-xs text-primary" href="/alerts">
            Open queue <ExternalLink className="ml-1 inline size-3" />
          </Link>
        </div>
        <div className="divide-y divide-border/45">
          {detections.alerts.slice(0, 8).map((alert) => (
            <div className="p-4" key={alert.fingerprint}>
              <div className="flex flex-wrap items-center gap-2">
                <StatusLabel
                  tone={alert.severity === "critical" ? "danger" : alert.severity === "high" ? "warning" : "info"}
                >
                  {alert.severity}
                </StatusLabel>
                <StatusLabel tone={alert.status === "resolved" ? "success" : "warning"}>{alert.status}</StatusLabel>
                <strong className="min-w-0 flex-1 truncate text-xs">{alert.title}</strong>
              </div>
              <p className="mt-2 line-clamp-2 text-xs leading-5 text-muted-foreground">{alert.summary}</p>
              <p className="mt-2 text-xs text-muted-foreground">
                {alert.deviceId ?? "No device"} · {alert.occurrenceCount} signal window(s)
              </p>
            </div>
          ))}
          {!detections.alerts.length ? (
            <DataState
              className="m-4"
              compact
              state="observed-zero"
              title="0 queued detections"
              description="The detection source is available and returned zero queued detections."
            />
          ) : null}
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-border/70 bg-card/58">
        <div className="flex items-center justify-between border-b border-border/60 px-5 py-4">
          <div>
            <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground">Incident workspace</p>
            <h2 className="mt-1 text-sm font-semibold">Active investigations</h2>
          </div>
          <Link className="text-xs text-primary" href="/incidents">
            Incident Center <ExternalLink className="ml-1 inline size-3" />
          </Link>
        </div>
        <div className="divide-y divide-border/45">
          {incidents.incidents
            .filter((item) => item.status !== "resolved")
            .slice(0, 8)
            .map((incident) => (
              <Link
                className="block p-4 transition hover:bg-primary/[0.025]"
                href={`/incidents/${encodeURIComponent(incident.id)}`}
                key={incident.id}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <StatusLabel
                    tone={
                      incident.severity === "critical" ? "danger" : incident.severity === "high" ? "warning" : "info"
                    }
                  >
                    {incident.priority}
                  </StatusLabel>
                  <StatusLabel tone={incident.status === "investigating" ? "info" : "warning"}>
                    {incident.status}
                  </StatusLabel>
                  <strong className="min-w-0 flex-1 truncate text-xs">{incident.title}</strong>
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  {incident.assignee} · {incident.assignedTeam.replaceAll("_", " ")} · verification{" "}
                  {incident.verificationState}
                </p>
                <p className="mt-1 line-clamp-2 text-xs">Next: {incident.nextAction}</p>
                {incident.blocker ? <p className="mt-1 text-xs text-warning">Blocked: {incident.blocker}</p> : null}
              </Link>
            ))}
          {!incidents.incidents.length ? (
            <DataState
              className="m-4"
              compact
              state="observed-zero"
              title="0 active incidents"
              description="The incident source is available and returned zero active incident workspaces."
            />
          ) : null}
        </div>
      </section>
    </div>
  );
}
