"use client";

import { ArrowRightLeft, ClipboardCheck, Focus, Network, ShieldAlert, Usb } from "lucide-react";
import { useMemo } from "react";

import { StatusLabel } from "@/components/ui/badge";
import { DataState } from "@/components/ui/data-state";
import { cn } from "@/lib/utils";
import type { EndpointActivitySummary } from "@/types/user-management";

import { relativeObserved, severityTone } from "./endpoint-control-model";

export function ActivityTimeline({ activity }: { activity?: EndpointActivitySummary }) {
  const rows = useMemo(() => {
    if (!activity) return [];
    const sessionRows = [
      activity.foregroundApplication
        ? {
            id: `fg-${activity.foregroundApplication.observedAt}`,
            title: "Foreground application",
            detail: `${activity.foregroundApplication.processName}${activity.foregroundApplication.pid ? ` · PID ${activity.foregroundApplication.pid}` : ""}`,
            observedAt: activity.foregroundApplication.observedAt,
            tone: "info" as const,
            icon: Focus,
          }
        : null,
      activity.clipboardActivity
        ? {
            id: `clipboard-${activity.clipboardActivity.observedAt}`,
            title: "Clipboard metadata changed",
            detail: `${activity.clipboardActivity.sourceProcess ?? "Unknown process"} · ${activity.clipboardActivity.formatCategory ?? "unknown format"} · content not collected`,
            observedAt: activity.clipboardActivity.observedAt,
            tone: "info" as const,
            icon: ClipboardCheck,
          }
        : null,
    ].filter((row): row is NonNullable<typeof row> => Boolean(row));

    return [
      ...sessionRows,
      ...activity.alerts.map((item) => ({
        id: `alert-${item.id}`,
        title: item.title,
        detail: item.summary,
        observedAt: item.observedAt,
        tone: severityTone(item.severity),
        icon: ShieldAlert,
      })),
      ...activity.usbDevices.map((item) => ({
        id: `usb-${item.id}-${item.observedAt}`,
        title: item.state === "connected" ? "USB device connected" : "USB device removed",
        detail: `${[item.vendor, item.product].filter(Boolean).join(" ") || "USB device"}${item.isStorage ? " · storage" : ""}`,
        observedAt: item.observedAt,
        tone: item.approved === false ? ("warning" as const) : ("info" as const),
        icon: Usb,
      })),
      ...activity.fileOperations
        .filter((item) => item.boundary === "removable" || item.transferDirection)
        .map((item) => ({
          id: `transfer-${item.id}`,
          title: "Removable transfer observed",
          detail: `${item.name ?? item.extension ?? "File metadata"} · ${item.transferDirection ?? "removable boundary"}`,
          observedAt: item.observedAt,
          tone: "warning" as const,
          icon: ArrowRightLeft,
        })),
      ...activity.networkConnections.slice(0, 8).map((item) => ({
        id: `net-${item.id}`,
        title: item.state === "listener" ? "Local listener observed" : "Network path observed",
        detail: `${item.processName ?? "Process"} → ${item.destination}`,
        observedAt: item.observedAt,
        tone: item.approved === false ? ("warning" as const) : ("info" as const),
        icon: Network,
      })),
    ]
      .sort((left, right) => right.observedAt.localeCompare(left.observedAt))
      .slice(0, 15);
  }, [activity]);

  if (!rows.length)
    return (
      <DataState
        className="m-4"
        compact
        state="not-collected"
        title="Endpoint activity not collected"
        description="No endpoint activity is available for this identity yet."
      />
    );
  return (
    <div>
      {rows.map((row, index) => {
        const Icon = row.icon;
        return (
          <div className="relative flex gap-3 px-4 py-3" key={row.id}>
            {index < rows.length - 1 ? (
              <span className="absolute left-[29px] top-9 h-[calc(100%-1.25rem)] w-px bg-border/70" />
            ) : null}
            <span
              className={cn(
                "relative z-10 mt-0.5 grid size-7 shrink-0 place-items-center rounded-full border bg-background",
                row.tone === "danger" && "border-danger/45 text-danger",
                row.tone === "warning" && "border-warning/45 text-warning",
                row.tone === "info" && "border-primary/35 text-primary",
                row.tone === "success" && "border-success/35 text-success",
              )}
            >
              <Icon className="size-3.5" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-3">
                <strong className="text-xs font-semibold">{row.title}</strong>
                <span className="shrink-0 text-xs text-muted-foreground" suppressHydrationWarning>
                  {relativeObserved(row.observedAt)}
                </span>
              </div>
              <p className="mt-1 truncate text-xs text-muted-foreground" title={row.detail}>
                {row.detail}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function SessionContext({ activity, platform }: { activity?: EndpointActivitySummary; platform?: string }) {
  const fg = activity?.foregroundApplication;
  const clipboard = activity?.clipboardActivity;
  if (platform === "linux") return <p className="rounded-lg border border-border p-4 text-sm text-muted-foreground">NOT_SUPPORTED_BY_PROVIDER · Foreground and clipboard context are not collected by the read-only Linux provider. Session presence is reported separately from logind observations.</p>;
  return (
    <section className="overflow-hidden rounded-xl border border-primary/20 bg-[radial-gradient(circle_at_0%_0%,color-mix(in_srgb,var(--primary)_9%,transparent),transparent_18rem),color-mix(in_srgb,var(--background)_84%,transparent)]">
      <div className="flex items-center justify-between border-b border-border/55 px-4 py-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">Live session context</p>
          <strong className="mt-1 block text-xs">Privacy-safe interactive awareness</strong>
        </div>
        <StatusLabel tone="success">No content</StatusLabel>
      </div>
      <div className="grid gap-px bg-border/45 sm:grid-cols-2">
        <div className="bg-card/70 p-4">
          <div className="flex items-start justify-between gap-3">
            <span className="grid size-8 place-items-center rounded-lg bg-primary/8 text-primary">
              <Focus className="size-4" />
            </span>
            <span className="text-xs text-muted-foreground" suppressHydrationWarning>
              {relativeObserved(fg?.observedAt)}
            </span>
          </div>
          <p className="mt-4 text-xs uppercase tracking-[0.12em] text-muted-foreground">Foreground application</p>
          <strong className="mt-1 block truncate text-sm">{fg?.processName ?? "Not observed"}</strong>
          <p className="mt-1 text-xs text-muted-foreground">
            {fg?.pid ? `PID ${fg.pid}` : "PID unavailable"} · window title and browser URL omitted
          </p>
        </div>
        <div className="bg-card/70 p-4">
          <div className="flex items-start justify-between gap-3">
            <span className="grid size-8 place-items-center rounded-lg bg-primary/8 text-primary">
              <ClipboardCheck className="size-4" />
            </span>
            <span className="text-xs text-muted-foreground" suppressHydrationWarning>
              {relativeObserved(clipboard?.observedAt)}
            </span>
          </div>
          <p className="mt-4 text-xs uppercase tracking-[0.12em] text-muted-foreground">Clipboard activity</p>
          <strong className="mt-1 block truncate text-sm">{clipboard?.sourceProcess ?? "Not observed"}</strong>
          <p className="mt-1 text-xs text-muted-foreground">
            {clipboard?.formatCategory ?? "No format"} · clipboard content is never collected
          </p>
        </div>
      </div>
    </section>
  );
}
