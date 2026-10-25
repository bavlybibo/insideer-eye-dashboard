"use client";

import { Activity, AppWindow, BellRing, FileInput, Headphones, Network, UserRoundCheck, Usb } from "lucide-react";

import { StatusLabel } from "@/components/ui/badge";
import { DataState } from "@/components/ui/data-state";
import type { DirectoryUser } from "@/types/user-management";

function observed(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export function UserEndpointActivity({ user, compact = false }: { user: DirectoryUser; compact?: boolean }) {
  const activity = user.endpointActivity;
  if (!activity) {
    return (
      <DataState
        compact
        state="not-collected"
        title="Endpoint activity not collected"
        description="No connected endpoint activity was returned for this identity."
      />
    );
  }

  const connectedUsb = activity.usbDevices.filter((device) => device.state === "connected");
  const operationalTimeline = [
    ...activity.operationalTimeline,
    ...(user.supportSummary?.recentSupportSessions ?? []).map((session) => ({
      id: `support:${session.id}`,
      eventType: "support_session",
      title: `Remote support ${session.state.replaceAll("_", " ")}`,
      detail: `${session.accessLevel.replaceAll("_", " ")} · ticket ${session.ticketId}`,
      observedAt: session.observedAt,
      provenance: session.provider,
      truthState: "provider_observed" as const,
      behaviorTruthClass: undefined,
    })),
  ]
    .sort((left, right) => right.observedAt.localeCompare(left.observedAt))
    .slice(0, 40);
  return (
    <section className="rounded-2xl border border-primary/18 bg-card/70 p-4 sm:p-5" aria-label="Live endpoint activity">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border/65 pb-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.13em] text-primary">
            Native Agent · provider observed
          </p>
          <h2 className="mt-1 text-lg font-semibold">Live endpoint activity</h2>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
            Current applications, USB state, metadata-only file operations, network destinations and correlated alerts
            from the connected endpoint Agent.
          </p>
        </div>
        <StatusLabel tone={activity.counts.alerts ? "warning" : "success"}>
          {activity.counts.alerts} alert{activity.counts.alerts === 1 ? "" : "s"}
        </StatusLabel>
      </header>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <EndpointMetric icon={AppWindow} label="Active apps" value={activity.counts.activeProcesses} />
        <EndpointMetric icon={Usb} label="USB connected" value={activity.counts.connectedUsbDevices} />
        <EndpointMetric icon={FileInput} label="File operations" value={activity.counts.fileOperations} />
        <EndpointMetric icon={Network} label="Network paths" value={activity.counts.networkConnections} />
        <EndpointMetric icon={BellRing} label="Alerts" value={activity.counts.alerts} />
      </div>

      <div className={compact ? "mt-4 grid gap-4" : "mt-5 grid gap-4 lg:grid-cols-2"}>
        <EndpointList
          empty="No authoritative console or RDP session is present in retained endpoint evidence."
          icon={UserRoundCheck}
          title="Windows session presence"
          items={activity.sessions.map((session) => ({
            id: String(session.sessionId),
            title: session.resolvedUser ?? "Identity unresolved",
            detail:
              "Session " +
              session.sessionId +
              " · " +
              (session.sessionType ?? "type unavailable") +
              " · " +
              (session.connectionState ?? "state unavailable") +
              " · " +
              (session.lockState ?? "lock unknown"),
            time: observed(session.observedAt),
            tone: session.connectionState === "active" && session.lockState !== "locked" ? "success" : "warning",
          }))}
        />
        <EndpointList
          empty="No process is currently inferred as running."
          icon={AppWindow}
          title="Currently running applications"
          items={activity.currentProcesses.slice(0, compact ? 8 : 20).map((process) => ({
            id: `${process.name}:${process.observedAt}`,
            title: process.name,
            detail: `${process.parentName ? `Parent ${process.parentName} · ` : ""}${process.privileged ? "Privileged process" : "Standard process"}`,
            time: observed(process.observedAt),
            tone: process.privileged ? "warning" : "success",
          }))}
        />
        <EndpointList
          empty="No USB device is currently connected."
          icon={Usb}
          title="USB and removable devices"
          items={(connectedUsb.length ? connectedUsb : activity.usbDevices.slice(0, 8)).map((device) => ({
            id: device.id,
            title: [device.vendor, device.product].filter(Boolean).join(" ") || "Removable device",
            detail: `${device.state}${device.approved === false ? " · not approved" : device.approved === true ? " · approved" : " · approval unknown"}`,
            time: observed(device.observedAt),
            tone:
              device.state === "connected" && device.approved === false
                ? "warning"
                : device.state === "connected"
                  ? "success"
                  : "info",
          }))}
        />
        <EndpointList
          empty="No file movement metadata has been retained."
          icon={FileInput}
          title="Recent file activity and transfer correlations"
          items={activity.fileOperations.slice(0, compact ? 8 : 20).map((item) => ({
            id: item.id,
            title: item.name ?? item.extension ?? "File metadata",
            detail: `${item.operation.replaceAll("_", " ")} · ${item.truthClass?.replaceAll("_", " ") ?? "legacy truth"}${item.operationSemantics ? ` · ${item.operationSemantics.replaceAll("_", " ")}` : ""}${item.internetOriginMetadata ? " · Internet-zone metadata" : ""}${item.classification ? ` · ${item.classification}` : ""}${item.sizeBytes ? ` · ${Math.max(1, Math.round(item.sizeBytes / 1024))} KB` : ""}`,
            time: observed(item.observedAt),
            tone: item.operation === "bulk_directory_copy" || item.classification === "restricted" ? "warning" : "info",
          }))}
        />
        <EndpointList
          empty="No process-to-destination path has been retained."
          icon={Network}
          title="Recent network destinations"
          items={activity.networkConnections.slice(0, compact ? 8 : 20).map((item) => ({
            id: item.id,
            title: item.destination,
            detail: `${item.processName ?? "Unknown process"}${item.category ? ` · ${item.category}` : ""}${item.approved === false ? " · not approved" : ""}`,
            time: observed(item.observedAt),
            tone: item.approved === false ? "warning" : "info",
          }))}
        />
      </div>

      {activity.alerts.length ? (
        <div className="mt-4 rounded-xl border border-warning/25 bg-warning/5 p-4">
          <div className="flex items-center gap-2">
            <BellRing className="size-4 text-warning" />
            <h3 className="text-sm font-semibold">Correlated endpoint alerts</h3>
          </div>
          <div className="mt-3 grid gap-2">
            {activity.alerts.slice(0, compact ? 5 : 12).map((alert) => (
              <article
                className="grid gap-1 rounded-lg border border-border/60 bg-background/45 px-3 py-2.5 sm:grid-cols-[minmax(0,1fr)_auto]"
                key={alert.id}
              >
                <div>
                  <strong className="text-sm">{alert.title}</strong>
                  <p className="mt-0.5 text-xs leading-5 text-muted-foreground">{alert.summary}</p>
                </div>
                <div className="flex items-center gap-2 sm:justify-end">
                  <StatusLabel
                    tone={
                      alert.severity === "critical"
                        ? "danger"
                        : alert.severity === "high" || alert.severity === "medium"
                          ? "warning"
                          : "info"
                    }
                  >
                    {alert.severity}
                  </StatusLabel>
                  <span className="text-xs text-muted-foreground">{observed(alert.observedAt)}</span>
                </div>
              </article>
            ))}
          </div>
        </div>
      ) : null}

      <section
        className="mt-4 rounded-xl border border-border/65 bg-background/40 p-4"
        aria-label="User operational timeline"
      >
        <div className="flex items-center gap-2">
          <Headphones className="size-4 text-primary" />
          <h3 className="text-sm font-semibold">Operational timeline</h3>
          <span className="ml-auto text-xs text-muted-foreground">Latest {operationalTimeline.length}</span>
        </div>
        {operationalTimeline.length ? (
          <div className="mt-3 divide-y divide-border/50">
            {operationalTimeline.map((event) => (
              <article className="grid gap-2 py-2.5 sm:grid-cols-[minmax(0,1fr)_auto]" key={event.id}>
                <div className="min-w-0">
                  <strong className="block truncate text-sm">{event.title}</strong>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">{event.detail}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Source {event.provenance} · {(event.behaviorTruthClass ?? event.truthState).replaceAll("_", " ")}
                  </p>
                </div>
                <time className="text-xs text-muted-foreground">{observed(event.observedAt)}</time>
              </article>
            ))}
          </div>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">
            No authoritative endpoint or support events are retained for this user.
          </p>
        )}
        <p className="mt-3 border-t border-border/50 pt-3 text-xs leading-5 text-muted-foreground">
          Events remain independent observations with their provider provenance. Temporal proximity is not presented as
          causality.
        </p>
      </section>

      <footer className="mt-4 flex items-start gap-2 text-xs leading-5 text-muted-foreground">
        <Activity className="mt-0.5 size-3.5 shrink-0" />
        Application state is inferred from the latest process start/stop observation. The Agent does not collect screen
        contents, keystrokes, clipboard contents, private messages, packet contents or raw file contents.
      </footer>
    </section>
  );
}

function EndpointMetric({ icon: Icon, label, value }: { icon: typeof Activity; label: string; value: number }) {
  return (
    <div className="rounded-xl border border-border/65 bg-background/45 p-3">
      <Icon className="size-4 text-primary" />
      <strong className="mt-3 block text-xl">{value}</strong>
      <span className="text-xs text-muted-foreground">{label}</span>
    </div>
  );
}

type EndpointListItem = {
  id: string;
  title: string;
  detail: string;
  time: string;
  tone: "success" | "info" | "warning";
};

function EndpointList({
  icon: Icon,
  title,
  empty,
  items,
}: {
  icon: typeof Activity;
  title: string;
  empty: string;
  items: EndpointListItem[];
}) {
  return (
    <section className="rounded-xl border border-border/65 bg-background/40 p-4">
      <div className="flex items-center gap-2">
        <Icon className="size-4 text-primary" />
        <h3 className="text-sm font-semibold">{title}</h3>
        <span className="ml-auto text-xs text-muted-foreground">{items.length}</span>
      </div>
      {items.length ? (
        <div className="mt-3 grid gap-2">
          {items.map((item) => (
            <article className="rounded-lg border border-border/50 bg-card/45 px-3 py-2" key={item.id}>
              <div className="flex items-start justify-between gap-3">
                <strong className="min-w-0 truncate text-sm">{item.title}</strong>
                <span
                  className={`mt-1 size-2 shrink-0 rounded-full ${item.tone === "warning" ? "bg-warning" : item.tone === "success" ? "bg-success" : "bg-primary"}`}
                />
              </div>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">{item.detail}</p>
              <time className="mt-1 block text-[0.68rem] text-muted-foreground/80">{item.time}</time>
            </article>
          ))}
        </div>
      ) : (
        <p className="mt-3 text-sm text-muted-foreground">{empty}</p>
      )}
    </section>
  );
}
