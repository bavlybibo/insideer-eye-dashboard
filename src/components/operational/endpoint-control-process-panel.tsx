"use client";

import { Fingerprint, LoaderCircle, TerminalSquare } from "lucide-react";
import { useState } from "react";

import { StatusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataState } from "@/components/ui/data-state";
import { linuxProcessObservationIdentity } from "@/lib/agents/process-observation-identity";
import type { EndpointActivitySummary } from "@/types/user-management";
import { relativeObserved } from "./endpoint-control-model";
import { EndpointObservationPager, useEndpointObservationPage } from "./endpoint-control-observation-query";
function hashShort(value?: string) {
  if (!value) return "Not hashed";
  return `${value.slice(0, 12)}…${value.slice(-6)}`;
}

export function ProcessView({ activity, agentId }: { activity?: EndpointActivitySummary; agentId: string }) {
  const [mode, setMode] = useState<"process_current" | "process_history">("process_current");
  const observations = useEndpointObservationPage(agentId, mode);
  const processes =
    observations.data?.events.map((event) => ({
      name: event.process?.name ?? "Unknown process",
      pid: event.process?.pid,
      instanceIdentity: linuxProcessObservationIdentity(event.metadata, event.process?.pid),
      startedAtEpochSeconds: event.process?.startedAtEpochSeconds,
      entityId: event.process?.entityId ?? event.entityIds?.process,
      parentEntityId: event.process?.parentEntityId ?? event.entityIds?.parentProcess,
      parentName: event.process?.parentName,
      privileged: event.process?.privileged === true,
      sha256: event.process?.sha256,
      signatureStatus: event.process?.signatureStatus,
      publisher: event.process?.publisher,
      userSidHash: event.process?.userSidHash,
      sessionId: event.process?.sessionId,
      foreground: event.process?.foreground,
      observedAt: event.occurredAt,
      confidence: event.confidence,
      eventType: event.eventType,
    })) ??
    activity?.currentProcesses ??
    [];
  if (observations.error)
    return (
      <DataState
        className="m-4"
        compact
        state="error"
        title="Process query unavailable"
        description={observations.error}
      />
    );
  if (observations.loading && !observations.data)
    return (
      <div className="grid min-h-48 place-items-center text-muted-foreground">
        <LoaderCircle className="size-5 animate-spin" />
      </div>
    );
  if (!processes.length)
    return (
      <DataState
        className="m-4"
        compact
        state="not-collected"
        title="Process state not collected"
        description="No process state has been observed for this endpoint in the selected view."
      />
    );
  return (
    <div className="p-3">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex rounded-md border border-border p-0.5">
          <Button
            onClick={() => setMode("process_current")}
            size="sm"
            variant={mode === "process_current" ? "secondary" : "ghost"}
          >
            Current snapshot
          </Button>
          <Button
            onClick={() => setMode("process_history")}
            size="sm"
            variant={mode === "process_history" ? "secondary" : "ghost"}
          >
            Event history
          </Button>
        </div>
        <StatusLabel tone="info">
          {observations.data?.coverage.mode.replaceAll("_", " ") ?? "bounded reconciliation"}
        </StatusLabel>
      </div>
      <div className="overflow-hidden rounded-xl border border-border/65">
        <EndpointObservationPager {...observations} />
        <div className="hidden grid-cols-[minmax(13rem,1.3fr)_6rem_minmax(10rem,.9fr)_minmax(10rem,.9fr)_7rem] gap-3 border-b border-border/60 bg-background/35 px-4 py-2 text-xs font-semibold uppercase tracking-[0.1em] text-muted-foreground lg:grid">
          <span>Process</span>
          <span>PID</span>
          <span>Binary trust</span>
          <span>Identity/session</span>
          <span>Observed</span>
        </div>
        <div className="divide-y divide-border/50">
          {processes.map((item, index) => (
            <div
              className="grid gap-2 bg-card/25 px-4 py-3 lg:grid-cols-[minmax(13rem,1.3fr)_6rem_minmax(10rem,.9fr)_minmax(10rem,.9fr)_7rem] lg:items-center"
              key={`${item.pid ?? item.name}-${item.observedAt}-${index}`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <TerminalSquare className="size-3.5 shrink-0 text-primary" />
                  <strong className="truncate text-xs">{item.name}</strong>
                  {item.foreground ? <StatusLabel tone="info">foreground</StatusLabel> : null}
                </div>
                <p className="mt-1 truncate text-xs text-muted-foreground">
                  {item.parentName ? `Parent ${item.parentName}` : "Parent not reported"} ·{" "}
                  {item.privileged ? "privileged" : "standard"} ·{" "}
                  {"eventType" in item && typeof item.eventType === "string"
                    ? item.eventType.replaceAll("_", " ")
                    : "current"}
                </p>
                <p className="mt-1 truncate font-mono text-[0.68rem] text-muted-foreground" title={item.entityId}>
                  {item.instanceIdentity?.platform === "linux" ? `Boot ${item.instanceIdentity.bootIdentity} · start ticks ${item.instanceIdentity.startIdentity.value}` : item.entityId
                    ? `Entity ${item.entityId}`
                    : "Exact process entity unavailable; response actions require revalidation"}
                </p>
              </div>
              <span className="text-xs font-mono">{item.pid ?? "—"}</span>
              <div className="min-w-0">
                <StatusLabel
                  tone={
                    item.signatureStatus?.toLowerCase().includes("valid")
                      ? "success"
                      : item.signatureStatus
                        ? "warning"
                        : "neutral"
                  }
                >
                  {item.signatureStatus ?? "Unknown signature"}
                </StatusLabel>
                <p className="mt-1 truncate text-xs text-muted-foreground" title={item.publisher}>
                  {item.publisher ?? hashShort(item.sha256)}
                </p>
              </div>
              <div className="min-w-0 text-xs text-muted-foreground">
                <span className="flex items-center gap-1">
                  <Fingerprint className="size-3" />
                  Session {item.sessionId ?? "—"}
                </span>
                <p className="mt-1 truncate font-mono" title={item.userSidHash}>
                  {hashShort(item.userSidHash)}
                </p>
              </div>
              <span className="text-xs text-muted-foreground" suppressHydrationWarning>
                {relativeObserved(item.observedAt)}
              </span>
            </div>
          ))}
        </div>
      </div>
      <p className="mt-3 text-xs leading-4 text-muted-foreground">
        {observations.data?.coverage.statement ?? "Current process state is a bounded reconciliation preview."}{" "}
        Exact-instance response uses the process entity ID when present and never weakens PID-reuse protections. Command
        line collection remains disabled.
      </p>
    </div>
  );
}
