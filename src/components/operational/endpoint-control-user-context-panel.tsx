"use client";

import { Clipboard, LockKeyhole, Monitor, UserRoundCheck } from "lucide-react";

import { StatusLabel } from "@/components/ui/badge";
import { DataState } from "@/components/ui/data-state";
import type { EndpointSelection } from "./endpoint-control-model";
import { relativeObserved } from "./endpoint-control-model";
import {
  EndpointObservationPager,
  observationMetadataNumber,
  observationMetadataString,
  useEndpointObservationPage,
} from "./endpoint-control-observation-query";
export function UserContextView({ selection }: { selection: EndpointSelection }) {
  const foreground = useEndpointObservationPage(selection.agent.id, "foreground");
  const clipboard = useEndpointObservationPage(selection.agent.id, "clipboard");
  const sessions = useEndpointObservationPage(selection.agent.id, "session");
  const sessionView = sessions.data?.currentSnapshotTruth;
  const linux = selection.agent.os === "linux";
  const foregroundSensor = selection.agent.sensorStates.find((sensor) => sensor.id === "foreground_activity");
  const clipboardSensor = selection.agent.sensorStates.find((sensor) => sensor.id === "clipboard_activity");
  return (
    <div className="grid gap-3 p-3 xl:grid-cols-2">
      <section className="overflow-hidden rounded-xl border border-border/65 bg-background/25 xl:col-span-2">
        <header className="flex items-center justify-between border-b border-border/55 px-4 py-3">
          <div>
            <p className="text-xs font-semibold uppercase text-muted-foreground">{linux ? "Observed Linux state" : "Authoritative Windows state"}</p>
            <h4 className="mt-1 text-xs font-semibold">Interactive session presence</h4>
          </div>
          <StatusLabel
            tone={sessionView?.availability === "OBSERVED" || sessionView?.availability === "VALID_EMPTY" ? "success" : sessions.error ? "danger" : "warning"}
          >
            {sessions.error ? "unavailable" : sessionView?.label ?? "Session presence unknown"}
          </StatusLabel>
        </header>
        {sessions.error ? (
          <DataState compact state="error" title="Session presence unavailable" description={sessions.error} />
        ) : null}
        <div className="grid gap-px bg-border/45 sm:grid-cols-2 xl:grid-cols-3">
          {sessions.data?.currentSessions?.map((session) => (
            <article className="bg-card/75 p-4" key={session.sessionId}>
              <div className="flex items-start justify-between gap-3">
                <span className="grid size-8 place-items-center rounded-lg bg-primary/10 text-primary">
                  {session.lockState === "locked" ? (
                    <LockKeyhole className="size-4" />
                  ) : (
                    <UserRoundCheck className="size-4" />
                  )}
                </span>
                <StatusLabel
                  tone={
                    session.connectionState === "active"
                      ? "success"
                      : session.connectionState === "disconnected"
                        ? "warning"
                        : "info"
                  }
                >
                  {session.connectionState.replaceAll("_", " ")}
                </StatusLabel>
              </div>
              <strong className="mt-3 block text-sm">{session.resolvedUser ?? "Identity unresolved"}</strong>
              <p className="mt-1 text-xs text-muted-foreground">
                Session {session.sessionId} · {session.sessionType.toUpperCase()} · {session.lockState}
              </p>
              <p className="mt-2 text-xs text-muted-foreground" suppressHydrationWarning>
                {session.startedAt ? `Logged on ${relativeObserved(session.startedAt)}` : "Logon time unavailable"} ·
                transition {relativeObserved(session.lastTransitionAt)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">{session.provider.replaceAll("_", " ")}</p>
            </article>
          ))}
        </div>
        {!sessions.loading && !sessions.error && !sessions.data?.currentSessions?.length ? (
          <DataState
            compact
            state={sessionView?.availability === "VALID_EMPTY" ? "observed-zero" : sessionView?.availability === "UNAVAILABLE" ? "provider-unavailable" : "unknown"}
            title={sessionView?.label ?? "Session presence unknown"}
            description={sessionView?.availability === "VALID_EMPTY" ? "The fresh provider snapshot is empty within its declared scope. Agent online state is a separate fact." : "An empty stale, degraded or unavailable snapshot does not establish that no user session exists."}
          />
        ) : null}
        <EndpointObservationPager {...sessions} />
        <div className="divide-y divide-border/50">
          {sessions.data?.events.slice(0, 12).map((event) => (
            <article className="grid gap-3 px-4 py-3 sm:grid-cols-[auto_minmax(0,1fr)_auto]" key={event.eventId}>
              <UserRoundCheck className="mt-0.5 size-4 text-primary" />
              <div>
                <strong className="text-xs">{event.eventType.replaceAll("_", " ")}</strong>
                <p className="mt-1 text-xs text-muted-foreground">
                  {observationMetadataString(event, "resolvedUser") ?? "Identity unavailable"} · session{" "}
                  {observationMetadataNumber(event, "sessionId") ?? "n/a"} ·{" "}
                  {observationMetadataString(event, "sessionType") ?? "type unavailable"} ·{" "}
                  {observationMetadataString(event, "lockState") ??
                    observationMetadataString(event, "connectionState") ??
                    "state unavailable"}
                </p>
              </div>
              <span className="text-xs text-muted-foreground" suppressHydrationWarning>
                {relativeObserved(event.occurredAt)}
              </span>
            </article>
          ))}
        </div>
        <p className="border-t border-border/55 px-4 py-3 text-xs leading-4 text-muted-foreground">
          {sessions.data?.coverage.statement ??
            (linux ? "Presence requires observed logind provider evidence; no RDP or lock-state inference is used." : "Presence requires the A2D3 SCM/WTS provider. No heartbeat or foreground inference is used.")}
        </p>
      </section>
      <section className="overflow-hidden rounded-xl border border-border/65 bg-background/25">
        <header className="flex items-center justify-between border-b border-border/55 px-4 py-3">
          <div>
            <p className="text-xs font-semibold uppercase text-muted-foreground">Interactive context</p>
            <h4 className="mt-1 text-xs font-semibold">Foreground process observations</h4>
          </div>
          <StatusLabel
            tone={
              foregroundSensor?.state === "active"
                ? "success"
                : foregroundSensor?.state === "error"
                  ? "danger"
                  : "warning"
            }
          >
            {linux ? "NOT_SUPPORTED_BY_PROVIDER" : foregroundSensor?.state ?? "not reported"}
          </StatusLabel>
        </header>
        <EndpointObservationPager {...foreground} />
        {foreground.error ? (
          <DataState compact state="error" title="Foreground query unavailable" description={foreground.error} />
        ) : null}
        <div className="divide-y divide-border/50">
          {foreground.data?.events.map((event) => (
            <article className="grid gap-3 px-4 py-3 sm:grid-cols-[auto_minmax(0,1fr)_auto]" key={event.eventId}>
              <Monitor className="mt-0.5 size-4 text-primary" />
              <div className="min-w-0">
                <strong className="block truncate text-xs">
                  {event.process?.name ?? observationMetadataString(event, "processName") ?? "Process unavailable"}
                </strong>
                <p className="mt-1 text-xs text-muted-foreground">
                  PID {event.process?.pid ?? observationMetadataNumber(event, "pid") ?? "n/a"} · session{" "}
                  {event.process?.sessionId ?? observationMetadataNumber(event, "sessionId") ?? "n/a"}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Active since {observationMetadataString(event, "activeSince") ?? event.occurredAt} · switch{" "}
                  {observationMetadataNumber(event, "switchCount") ?? "n/a"}
                </p>
              </div>
              <span className="text-xs text-muted-foreground" suppressHydrationWarning>
                {relativeObserved(event.occurredAt)}
              </span>
            </article>
          ))}
        </div>
        {!foreground.data?.events.length && !foreground.loading && !foreground.error ? (
          <DataState
            compact
            state="not-collected"
            title="Foreground unavailable"
            description={linux ? "NOT_SUPPORTED_BY_PROVIDER · Linux read-only integration has no foreground provider." : "No foreground process observation is available. Service-mode H13 may report this sensor as not supported when no continuous session provider is present."}
          />
        ) : null}
        <p className="border-t border-border/55 px-4 py-3 text-xs leading-4 text-muted-foreground">
          {foreground.data?.coverage.statement ?? "Process identity and focus timing only."}
        </p>
      </section>
      <section className="overflow-hidden rounded-xl border border-border/65 bg-background/25">
        <header className="flex items-center justify-between border-b border-border/55 px-4 py-3">
          <div>
            <p className="text-xs font-semibold uppercase text-muted-foreground">Metadata only</p>
            <h4 className="mt-1 text-xs font-semibold">Clipboard change observations</h4>
          </div>
          <StatusLabel
            tone={
              clipboardSensor?.state === "active"
                ? "success"
                : clipboardSensor?.state === "error"
                  ? "danger"
                  : "warning"
            }
          >
            {linux ? "NOT_SUPPORTED_BY_PROVIDER" : clipboardSensor?.state ?? "not reported"}
          </StatusLabel>
        </header>
        <EndpointObservationPager {...clipboard} />
        {clipboard.error ? (
          <DataState compact state="error" title="Clipboard query unavailable" description={clipboard.error} />
        ) : null}
        <div className="divide-y divide-border/50">
          {clipboard.data?.events.map((event) => (
            <article className="grid gap-3 px-4 py-3 sm:grid-cols-[auto_minmax(0,1fr)_auto]" key={event.eventId}>
              <Clipboard className="mt-0.5 size-4 text-primary" />
              <div className="min-w-0">
                <strong className="block truncate text-xs">
                  {event.process?.name ??
                    observationMetadataString(event, "sourceProcess") ??
                    "Source process unavailable"}
                </strong>
                <p className="mt-1 text-xs text-muted-foreground">
                  {observationMetadataString(event, "formatCategory") ?? "Format unavailable"} · change{" "}
                  {observationMetadataNumber(event, "changeCount") ?? "observed"}
                </p>
                <p className="mt-1 text-xs font-semibold text-success">Clipboard content not collected</p>
              </div>
              <span className="text-xs text-muted-foreground" suppressHydrationWarning>
                {relativeObserved(event.occurredAt)}
              </span>
            </article>
          ))}
        </div>
        {!clipboard.data?.events.length && !clipboard.loading && !clipboard.error ? (
          <DataState
            compact
            state="not-collected"
            title="Clipboard metadata unavailable"
            description="No clipboard metadata observation is available. A change observation does not prove the exact copied text or file."
          />
        ) : null}
        <p className="border-t border-border/55 px-4 py-3 text-xs leading-4 text-muted-foreground">
          {clipboard.data?.coverage.statement ?? "Clipboard content is outside the collection contract."}
        </p>
      </section>
    </div>
  );
}
