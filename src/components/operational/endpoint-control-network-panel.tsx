"use client";

import { LoaderCircle, Network } from "lucide-react";

import { StatusLabel } from "@/components/ui/badge";
import { DataState } from "@/components/ui/data-state";
import { linuxObservationLabel } from "@/lib/agents/provider-profile";
import type { EndpointActivitySummary } from "@/types/user-management";
import { relativeObserved } from "./endpoint-control-model";
import { EndpointObservationPager, useEndpointObservationPage } from "./endpoint-control-observation-query";
export function NetworkView({ activity, agentId }: { activity?: EndpointActivitySummary; agentId: string }) {
  const observations = useEndpointObservationPage(agentId, "network");
  const connections =
    observations.data?.events.map((event) => ({
      id: event.eventId,
      processName: event.process?.name,
      processEntityId: event.process?.entityId ?? event.entityIds?.process,
      pid: event.process?.pid,
      destination:
        event.eventType === "network_listener"
          ? `${event.destination?.localIp ?? "0.0.0.0"}:${event.destination?.localPort ?? "?"}`
          : `${event.destination?.domain ?? event.destination?.ip ?? "Unknown destination"}${event.destination?.remotePort ? `:${event.destination.remotePort}` : ""}`,
      localIp: event.destination?.localIp,
      localPort: event.destination?.localPort,
      protocol: event.destination?.protocol,
      direction: event.destination?.direction,
      addressScope: event.destination?.addressScope,
      state: event.eventType === "network_listener" ? ("listener" as const) : ("connection" as const),
      observedAt: event.occurredAt,
      provider: event.source,
      observationLabel: linuxObservationLabel(event),
    })) ??
    activity?.networkConnections ??
    [];
  if (observations.error)
    return (
      <DataState
        className="m-4"
        compact
        state="error"
        title="Network query unavailable"
        description={observations.error}
      />
    );
  if (observations.loading && !observations.data)
    return (
      <div className="grid min-h-48 place-items-center text-muted-foreground">
        <LoaderCircle className="size-5 animate-spin" />
      </div>
    );
  if (!connections.length)
    return (
      <DataState
        className="m-4"
        compact
        state="not-collected"
        title="Network state not collected"
        description="No process-attributed network paths or listeners have been observed for this endpoint."
      />
    );
  return (
    <div className="p-3">
      <div className="overflow-hidden rounded-xl border border-border/65">
        <EndpointObservationPager {...observations} />
        <div className="hidden grid-cols-[minmax(12rem,1fr)_minmax(12rem,1.2fr)_7rem_8rem_7rem] gap-3 border-b border-border/60 bg-background/35 px-4 py-2 text-xs font-semibold uppercase tracking-[0.1em] text-muted-foreground lg:grid">
          <span>Process</span>
          <span>Path</span>
          <span>Protocol</span>
          <span>Scope</span>
          <span>Seen</span>
        </div>
        <div className="divide-y divide-border/50">
          {connections.map((item) => (
            <div
              className="grid gap-2 bg-card/25 px-4 py-3 lg:grid-cols-[minmax(12rem,1fr)_minmax(12rem,1.2fr)_7rem_8rem_7rem] lg:items-center"
              key={item.id}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Network className="size-3.5 text-primary" />
                  <strong className="truncate text-xs">{item.processName ?? "Process unavailable"}</strong>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {item.pid ? `PID ${item.pid}` : "PID n/a"} · {item.direction ?? "direction n/a"}
                </p>
                {"processEntityId" in item && item.processEntityId ? (
                  <p className="mt-1 truncate font-mono text-[0.68rem] text-muted-foreground">{item.processEntityId}</p>
                ) : null}
              </div>
              <div className="min-w-0">
                <strong className="block truncate text-xs" title={item.destination}>
                  {item.destination}
                </strong>
                <p className="mt-1 truncate text-xs text-muted-foreground">
                  Local {item.localIp ?? "?"}:{item.localPort ?? "?"}
                </p>
              </div>
              <StatusLabel tone={item.state === "listener" ? "info" : "success"}>
                {item.protocol ?? "tcp"} · {item.observationLabel ?? item.state}
              </StatusLabel>
              <StatusLabel tone={item.addressScope === "public" ? "warning" : "neutral"}>
                {item.addressScope ?? "unknown"}
              </StatusLabel>
              <span className="text-xs text-muted-foreground" suppressHydrationWarning>
                {relativeObserved(item.observedAt)}
              </span>
            </div>
          ))}
        </div>
      </div>
      <p className="mt-3 text-xs leading-4 text-muted-foreground">
        {observations.data?.coverage.statement ?? "Network state is a bounded endpoint preview."} Addresses, ports,
        protocol, direction and exact process identity are shown when available. Packet payload collection is disabled.
      </p>
    </div>
  );
}
