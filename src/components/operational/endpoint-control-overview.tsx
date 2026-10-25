"use client";

import { AppWindow, ArrowRightLeft, CheckCircle2, FileClock, Network, ShieldAlert, Usb } from "lucide-react";

import { StatusLabel } from "@/components/ui/badge";
import { DataState } from "@/components/ui/data-state";
import { cn } from "@/lib/utils";
import type { EndpointActivitySummary } from "@/types/user-management";

import { relativeObserved, severityTone } from "./endpoint-control-model";
import { ActivityTimeline, SessionContext } from "./endpoint-control-overview-session";

export function EndpointOverview({ activity, platform }: { activity?: EndpointActivitySummary; platform?: string }) {
  const removableTransfers =
    activity?.fileOperations.filter((item) => item.boundary === "removable" || item.transferDirection) ?? [];
  return (
    <div className="grid gap-3 p-3 xl:grid-cols-[minmax(0,1.15fr)_minmax(18rem,.72fr)]">
      <div className="grid min-w-0 gap-3">
        <SessionContext activity={activity} platform={platform} />

        <div className="grid gap-3 lg:grid-cols-2">
          <section className="rounded-xl border border-border/65 bg-background/25 p-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Process trust</p>
                <strong className="mt-1 block text-lg">{activity?.counts.activeProcesses ?? 0}</strong>
              </div>
              <AppWindow className="size-4 text-primary" />
            </div>
            <div className="mt-2 divide-y divide-border/45">
              {activity?.currentProcesses.slice(0, 6).map((item, index) => (
                <div
                  className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 py-2"
                  key={`${item.pid ?? item.name}-${index}`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <strong className="truncate text-xs">{item.name}</strong>
                      {item.foreground ? <StatusLabel tone="info">foreground</StatusLabel> : null}
                    </div>
                    <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                      {item.pid ? `PID ${item.pid}` : "PID n/a"} · {item.signatureStatus ?? "signature unknown"}
                      {item.publisher ? ` · ${item.publisher}` : ""}
                    </span>
                  </div>
                  <StatusLabel
                    tone={
                      item.privileged
                        ? "warning"
                        : item.signatureStatus?.toLowerCase().includes("valid")
                          ? "success"
                          : "neutral"
                    }
                  >
                    {item.privileged ? "privileged" : "observed"}
                  </StatusLabel>
                </div>
              ))}
              {!activity?.currentProcesses.length ? (
                <DataState
                  compact
                  state="not-collected"
                  title="Process state not collected"
                  description="No current process state was observed."
                />
              ) : null}
            </div>
          </section>

          <section className="rounded-xl border border-border/65 bg-background/25 p-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  Network surface
                </p>
                <strong className="mt-1 block text-lg">
                  {activity?.counts.networkConnections ?? 0}
                  <span className="ml-1 text-xs font-normal text-muted-foreground">
                    paths · {activity?.counts.networkListeners ?? 0} listeners
                  </span>
                </strong>
              </div>
              <Network className="size-4 text-primary" />
            </div>
            <div className="mt-2 divide-y divide-border/45">
              {activity?.networkConnections.slice(0, 6).map((item) => (
                <div className="py-2" key={item.id}>
                  <div className="flex items-center justify-between gap-2">
                    <strong className="max-w-[78%] truncate text-xs">{item.destination}</strong>
                    <StatusLabel
                      tone={item.state === "listener" ? "info" : item.approved === false ? "warning" : "success"}
                    >
                      {item.state}
                    </StatusLabel>
                  </div>
                  <p className="mt-1 truncate text-xs text-muted-foreground">
                    {item.processName ?? "Unknown process"} · {item.protocol ?? "tcp"} ·{" "}
                    {item.direction ?? "unknown direction"} · {item.addressScope ?? "scope n/a"}
                  </p>
                </div>
              ))}
              {!activity?.networkConnections.length ? (
                <DataState
                  compact
                  state="not-collected"
                  title="Network paths not collected"
                  description="No process-attributed network path was observed."
                />
              ) : null}
            </div>
          </section>
        </div>

        <section className="rounded-xl border border-border/65 bg-background/25 p-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                Removable data boundary
              </p>
              <strong className="mt-1 block text-lg">
                {removableTransfers.length}
                <span className="ml-1 text-xs font-normal text-muted-foreground">correlated transfers</span>
              </strong>
            </div>
            <ArrowRightLeft className="size-4 text-primary" />
          </div>
          <div className="mt-2 grid gap-2 md:grid-cols-2">
            {removableTransfers.slice(0, 4).map((item) => (
              <div className="rounded-lg border border-border/55 bg-card/45 p-2.5" key={item.id}>
                <div className="flex items-center justify-between gap-2">
                  <strong className="truncate text-xs">{item.name ?? item.extension ?? "File metadata"}</strong>
                  <StatusLabel tone="warning">{item.transferDirection ?? "removable"}</StatusLabel>
                </div>
                <p className="mt-1 truncate text-xs text-muted-foreground" suppressHydrationWarning>
                  {item.sizeBytes ? `${Math.max(1, Math.round(item.sizeBytes / 1024))} KB` : "size n/a"} ·{" "}
                  {item.sha256 ? `SHA ${item.sha256.slice(0, 12)}…` : "hash pending"} ·{" "}
                  {relativeObserved(item.observedAt)}
                </p>
              </div>
            ))}
            {!removableTransfers.length ? (
              <DataState
                className="col-span-full"
                compact
                state="no-data-window"
                title="No removable transfers in window"
                description="No file boundary crossing to removable storage was observed in the hydrated window."
              />
            ) : null}
          </div>
        </section>
      </div>

      <div className="grid min-w-0 gap-3">
        <section className="overflow-hidden rounded-xl border border-border/65 bg-background/25">
          <div className="flex items-center justify-between border-b border-border/60 px-4 py-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                Activity timeline
              </p>
              <strong className="mt-1 block text-xs">Session + device evidence</strong>
            </div>
            <FileClock className="size-4 text-primary" />
          </div>
          <ActivityTimeline activity={activity} />
        </section>

        <section className="rounded-xl border border-border/65 bg-background/25 p-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                Recent USB history
              </p>
              <strong className="mt-1 block text-lg">{activity?.counts.connectedUsbDevices ?? 0}</strong>
            </div>
            <Usb className="size-4 text-primary" />
          </div>
          <div className="mt-2 divide-y divide-border/45">
            {activity?.usbDevices.slice(0, 4).map((item) => (
              <div className="flex items-center justify-between gap-2 py-2" key={`${item.id}-${item.observedAt}`}>
                <div className="min-w-0">
                  <strong className="block truncate text-xs">
                    {[item.vendor, item.product].filter(Boolean).join(" ") || "USB device"}
                  </strong>
                  <span className="text-xs text-muted-foreground" suppressHydrationWarning>
                    {item.deviceClass ?? (item.isStorage ? "storage" : "device")} · {relativeObserved(item.observedAt)}
                  </span>
                </div>
                <StatusLabel
                  tone={item.state === "connected" ? (item.approved === false ? "warning" : "success") : "info"}
                >
                  {item.approved === false ? "unapproved" : item.state}
                </StatusLabel>
              </div>
            ))}
            {!activity?.usbDevices.length ? (
              <DataState
                compact
                state="observed-zero"
                title="0 USB transitions"
                description="The endpoint source returned zero USB transition observations."
              />
            ) : null}
          </div>
        </section>

        <section className="rounded-xl border border-border/65 bg-background/25 p-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Recent alerts</p>
              <strong className="mt-1 block text-lg">{activity?.counts.alerts ?? 0}</strong>
            </div>
            <ShieldAlert className="size-4 text-warning" />
          </div>
          <div className="mt-2 space-y-2">
            {activity?.alerts.slice(0, 3).map((item) => (
              <div
                className={cn(
                  "rounded-lg border p-2.5",
                  severityTone(item.severity) === "danger"
                    ? "border-danger/25 bg-danger/[0.035]"
                    : "border-warning/25 bg-warning/[0.035]",
                )}
                key={item.id}
              >
                <div className="flex items-start justify-between gap-2">
                  <strong className="text-xs">{item.title}</strong>
                  <StatusLabel tone={severityTone(item.severity)}>{item.severity}</StatusLabel>
                </div>
                <p className="mt-1 text-xs leading-4 text-muted-foreground">{item.summary}</p>
              </div>
            ))}
            {!activity?.alerts.length ? (
              <div className="rounded-lg border border-success/20 bg-success/[0.035] p-3 text-xs text-muted-foreground">
                <CheckCircle2 className="mb-2 size-4 text-success" />
                No explicit endpoint detection is active in the hydrated activity window.
              </div>
            ) : null}
          </div>
        </section>
      </div>
    </div>
  );
}
