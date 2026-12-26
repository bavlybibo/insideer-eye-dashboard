import Link from "next/link";
import { StatusLabel } from "@/components/ui/badge";
import { DataState } from "@/components/ui/data-state";
import { eventDetail, eventTitle } from "@/services/endpoint-intelligence.shared";
import type { getLiveSituation } from "@/services/operational-views.service";

type SituationEvent = Awaited<ReturnType<typeof getLiveSituation>>["recentEvents"][number];

function severityTone(severity: SituationEvent["severity"]) {
  if (severity === "critical") return "danger" as const;
  if (severity === "high" || severity === "medium") return "warning" as const;
  return "info" as const;
}

export function CommandEvidenceLedger({ events, online, canInspect }: { events: SituationEvent[]; online: boolean; canInspect?: boolean }) {
  return (
    <section className="command-evidence-stream">
      <div className="command-center-heading">
        <div>
          <span>Recent meaningful change</span>
          <h2>Latest endpoint evidence</h2>
        </div>
        <StatusLabel tone={events.length ? "success" : "neutral"}>
          {events.length ? "Observed" : "No data window"}
        </StatusLabel>
      </div>
      {events.length ? (
        <div className="command-evidence-table" role="table" aria-label="Latest endpoint evidence">
          <div role="rowgroup">
            <div role="row">
              <div role="columnheader">Event</div>
              <div role="columnheader">Detail</div>
              <div role="columnheader">Entity</div>
              <div role="columnheader">Severity</div>
              <div role="columnheader">Observed</div>
            </div>
          </div>
          <div role="rowgroup">
            {events.slice(0, 14).map((event) => (
              <div role="row" key={event.eventId}>
                <div role="cell">
                  <strong>{eventTitle(event)}</strong>
                </div>
                <div role="cell">{eventDetail(event)}</div>
                <div role="cell" className="min-w-0">
                  {event.deviceId && canInspect ? (
                    <Link className="block truncate text-primary hover:underline" href={"/devices/" + encodeURIComponent(event.deviceId)} title={event.deviceId}>{event.deviceId}</Link>
                  ) : event.deviceId ?? "No device"}
                  {event.userId && <small className="block truncate text-muted-foreground" title={event.userId}>{event.userId}</small>}
                </div>
                <div role="cell">
                  <StatusLabel tone={severityTone(event.severity)}>{event.severity}</StatusLabel>
                </div>
                <div role="cell">{new Date(event.occurredAt).toLocaleString("en-GB", {timeZone:"UTC"}) + " UTC"}</div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <DataState
          state={online ? "no-data-window" : "provider-unavailable"}
          title={online ? "No observations in the retained window" : "Endpoint observations unavailable"}
          description={
            online
              ? "The endpoint source is available but returned no recent records."
              : "No connected managed endpoint can establish current operational truth."
          }
        />
      )}
    </section>
  );
}
