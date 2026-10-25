"use client";

import type { IamAdminAuditEvent } from "@/types/iam-admin";
import { StatusLabel } from "@/components/ui/badge";
import { Pane, PaneHeader, stateTone, Table, when } from "./iam-admin-shared";

export function Audit({ events }: { events: IamAdminAuditEvent[] }) {
  return (
    <Pane className="mt-4">
      <PaneHeader
        title="Authority Audit"
        detail="Authorization decisions and authority mutations only. Authentication context is redacted and secrets are excluded."
      />
      <Table<IamAdminAuditEvent>
        columns={[
          { key: "time", header: "Time", cell: (event) => when(event.occurredAt) },
          { key: "type", header: "Type", cell: (event) => event.kind },
          { key: "actor", header: "Actor", cell: (event) => event.actor ?? "System" },
          {
            key: "action",
            header: "Action / target",
            priority: "primary",
            cell: (event) => (
              <>
                <strong>{event.action}</strong>
                <span className="block text-xs text-muted-foreground">{event.target ?? "No target recorded"}</span>
              </>
            ),
          },
          { key: "scope", header: "Scope", cell: (event) => event.scope },
          {
            key: "result",
            header: "Result",
            cell: (event) => <StatusLabel tone={stateTone(event.result)}>{event.result}</StatusLabel>,
          },
          {
            key: "reason",
            header: "Reason",
            cell: (event) => <span className="block max-w-xs">{event.reason ?? "Not supplied"}</span>,
          },
          {
            key: "receipt",
            header: "Receipt",
            cell: (event) => (
              <>
                <code className="text-xs">{event.decisionId ?? event.id}</code>
                <span className="block text-xs text-muted-foreground">
                  {event.correlationId ?? "No correlation ID"}
                </span>
                {event.authenticationContext ? (
                  <span className="block text-xs text-muted-foreground">
                    {event.authenticationContext.method ?? "unknown"} ·{" "}
                    {event.authenticationContext.interactive ? "interactive" : "non-interactive"}
                    {event.authenticationContext.mfa ? " · MFA" : ""}
                  </span>
                ) : null}
              </>
            ),
          },
        ]}
        empty="No authority event is retained in this scope."
        getRowKey={(event) => `${event.kind}:${event.id}`}
        label="Authority audit"
        rows={events}
      />
    </Pane>
  );
}

export function AuditList({ events }: { events: IamAdminAuditEvent[] }) {
  return (
    <ol className="grid">
      {events.map((event) => (
        <li className="border-b border-border/50 p-3 text-xs last:border-b-0" key={`${event.kind}:${event.id}`}>
          <div className="flex justify-between gap-3">
            <strong>{event.action}</strong>
            <StatusLabel tone={stateTone(event.result)}>{event.result}</StatusLabel>
          </div>
          <p className="mt-1 text-muted-foreground">{event.reason ?? event.target ?? "Authority event"}</p>
          <time className="mt-1 block text-muted-foreground">{when(event.occurredAt)}</time>
        </li>
      ))}
    </ol>
  );
}
