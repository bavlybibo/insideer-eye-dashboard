"use client";

import { Activity, Gauge, Keyboard, MonitorUp, MousePointer2, Play, ShieldCheck, TriangleAlert, Wrench } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent, WheelEvent } from "react";

import { StatusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { RemoteSupportItAction, RemoteSupportProviderCapability, RemoteSupportSession } from "@/types/support";

type Props = {
  session: RemoteSupportSession;
  canControl: boolean;
  canElevation: boolean;
  canItAction: boolean;
  onNotice: (message: string, tone?: "success" | "error") => void;
};

const actionLabels: Record<RemoteSupportItAction, string> = {
  run_connection_test: "Connection test",
  collect_diagnostics: "Collect diagnostics",
  flush_dns: "Flush DNS",
  renew_ip: "Renew IP",
  restart_explorer: "Restart Explorer",
  restart_print_spooler: "Restart Print Spooler",
  restart_windows_audio: "Restart Windows Audio",
  refresh_policy: "Refresh policy",
  restart_agent: "Restart Agent",
};

const capabilityLabels: Record<RemoteSupportProviderCapability, string> = {
  screen_view: "Screen view",
  mouse_keyboard_control: "Mouse + keyboard",
  multi_monitor_virtual_desktop: "Multi-monitor",
  jit_elevation_broker: "JIT elevation",
  typed_it_actions: "Typed IT actions",
};

const disruptiveActions = new Set<RemoteSupportItAction>([
  "restart_explorer",
  "restart_print_spooler",
  "restart_windows_audio",
  "restart_agent",
]);

const virtualKeys: Record<string, number> = {
  Enter: 13, Escape: 27, Backspace: 8, Tab: 9, Delete: 46,
  ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40,
  Home: 36, End: 35, PageUp: 33, PageDown: 34, " ": 32,
  Shift: 16, Control: 17, Alt: 18, Meta: 91,
};

function keyCode(key: string) {
  if (virtualKeys[key]) return virtualKeys[key];
  if (/^[a-z0-9]$/i.test(key)) return key.toUpperCase().charCodeAt(0);
  if (/^F(?:[1-9]|1[0-2])$/.test(key)) return 111 + Number(key.slice(1));
  return undefined;
}

export function RemoteSupportLivePanel({ session, canControl, canElevation, canItAction, onNotice }: Props) {
  const [frameNonce, setFrameNonce] = useState(Date.now());
  const [frameReady, setFrameReady] = useState(false);
  const [frameLoadedAt, setFrameLoadedAt] = useState<number>();
  const [itAction, setItAction] = useState<RemoteSupportItAction>(session.itActionsAvailable?.[0] ?? "run_connection_test");
  const [reason, setReason] = useState("");
  const [disruptiveConfirmed, setDisruptiveConfirmed] = useState(false);
  const [sending, setSending] = useState(false);
  const lastMove = useRef(0);

  const active = session.state === "active" && session.visibleSessionBanner;
  const capabilities = useMemo(() => session.providerCapabilities ?? [], [session.providerCapabilities]);
  const canInput = active
    && canControl
    && session.accessLevel !== "view_only"
    && (session.accessLevel !== "elevated" || canElevation)
    && capabilities.includes("mouse_keyboard_control");
  const canView = active && capabilities.includes("screen_view");
  const elevatedActions = useMemo(() => new Set<RemoteSupportItAction>(["renew_ip", "restart_print_spooler", "restart_windows_audio", "restart_agent"]), []);
  const actions = useMemo(() => (session.itActionsAvailable ?? []).filter((action) => canItAction && (canElevation || !elevatedActions.has(action))), [session.itActionsAvailable, canItAction, canElevation, elevatedActions]);
  const selectedActionIsDisruptive = disruptiveActions.has(itAction);

  useEffect(() => {
    if (!canView) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setFrameNonce(Date.now());
    }, 1250);
    return () => window.clearInterval(timer);
  }, [canView, session.id]);

  useEffect(() => {
    if (actions.length && !actions.includes(itAction)) setItAction(actions[0]);
  }, [actions, itAction]);

  useEffect(() => {
    setDisruptiveConfirmed(false);
  }, [itAction]);

  async function post(payload: unknown, quiet = false) {
    const response = await fetch(`/api/support/sessions/${encodeURIComponent(session.id)}/provider-events`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      if (response.status === 428 && body?.error?.code === "STEP_UP_REQUIRED" && body?.error?.details?.reauthenticateUrl) {
        onNotice("Fresh MFA authentication is required. Redirecting to enterprise SSO…", "error");
        window.location.assign(String(body.error.details.reauthenticateUrl));
        return false;
      }
      if (!quiet) throw new Error(body?.error?.message ?? "Remote-support provider action failed.");
    }
    return response.ok;
  }

  function coords(event: PointerEvent<HTMLDivElement> | WheelEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const targetW = typeof session.mediaState?.width === "number" && session.mediaState.width > 0 ? session.mediaState.width : Math.round(rect.width);
    const targetH = typeof session.mediaState?.height === "number" && session.mediaState.height > 0 ? session.mediaState.height : Math.round(rect.height);
    return {
      x: Math.max(0, Math.min(targetW - 1, Math.round(((event.clientX - rect.left) / Math.max(1, rect.width)) * targetW))),
      y: Math.max(0, Math.min(targetH - 1, Math.round(((event.clientY - rect.top) / Math.max(1, rect.height)) * targetH))),
    };
  }

  function pointer(kind: "pointer_move" | "pointer_button_down" | "pointer_button_up", event: PointerEvent<HTMLDivElement>) {
    if (!canInput) return;
    if (kind === "pointer_button_down") event.currentTarget.focus();
    if (kind === "pointer_move" && Date.now() - lastMove.current < 100) return;
    if (kind === "pointer_move") lastMove.current = Date.now();
    const button = event.button === 2 ? "right" : event.button === 1 ? "middle" : "left";
    void post({ kind: "input", input: { kind, ...coords(event), ...(kind === "pointer_move" ? {} : { button }) } }, true);
  }

  function keyboard(kind: "key_down" | "key_up", event: KeyboardEvent<HTMLDivElement>) {
    if (!canInput) return;
    const virtualKey = keyCode(event.key);
    if (!virtualKey) return;
    event.preventDefault();
    void post({ kind: "input", input: { kind, virtualKey } }, true);
  }

  async function runItAction() {
    if (!actions.includes(itAction) || reason.trim().length < 12) return;
    if (selectedActionIsDisruptive && !disruptiveConfirmed) return;
    setSending(true);
    try {
      await post({ kind: "it_action", action: itAction, reason: reason.trim() });
      onNotice(`${actionLabels[itAction]} queued inside the employee-consented session.`, "success");
      setReason("");
      setDisruptiveConfirmed(false);
    } catch (error) {
      onNotice(error instanceof Error ? error.message : "IT action failed.", "error");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-4">
      <section className="overflow-hidden rounded-xl border border-border/70 bg-background/35">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 px-3.5 py-3">
          <div className="flex items-center gap-2"><MonitorUp className="size-4 text-primary" /><div><strong className="block text-xs">Attended provider surface</strong><span className="text-xs text-muted-foreground">Provider truth only · no inferred pixels or input capability</span></div></div>
          <div className="flex items-center gap-1.5"><StatusLabel tone={canView ? "success" : "warning"}>{session.providerState.replaceAll("_", " ")}</StatusLabel><StatusLabel tone={session.accessLevel === "elevated" ? "warning" : session.accessLevel === "control" ? "info" : "neutral"}>{session.accessLevel.replaceAll("_", " ")}</StatusLabel></div>
        </div>

        <div className="grid gap-px bg-border/50 sm:grid-cols-3">
          <div className="bg-card/70 p-3"><span className="text-xs uppercase tracking-[.12em] text-muted-foreground">Transport</span><strong className="mt-1 block text-xs">{String(session.mediaState?.transport ?? "Not reported")}</strong></div>
          <div className="bg-card/70 p-3"><span className="text-xs uppercase tracking-[.12em] text-muted-foreground">Observed FPS</span><strong className="mt-1 block text-xs">{typeof session.mediaState?.observedFps === "number" ? session.mediaState.observedFps : "Not reported"}</strong></div>
          <div className="bg-card/70 p-3"><span className="text-xs uppercase tracking-[.12em] text-muted-foreground">Encryption</span><strong className="mt-1 block text-xs">{session.mediaState?.encrypted === true ? "Provider reported" : "Not attested"}</strong></div>
        </div>
      </section>

      {canView ? (
        <div
          aria-label={canInput ? "Remote support screen. Mouse and keyboard control are active." : "Remote support screen. View-only access is active."}
          className={`relative overflow-hidden rounded-xl border bg-black/90 outline-none ${canInput ? "border-primary/45 focus:ring-2 focus:ring-primary/35" : "border-border/70"}`}
          onContextMenu={(event) => event.preventDefault()}
          onKeyDown={(event) => keyboard("key_down", event)}
          onKeyUp={(event) => keyboard("key_up", event)}
          onPointerDown={(event) => pointer("pointer_button_down", event)}
          onPointerMove={(event) => pointer("pointer_move", event)}
          onPointerUp={(event) => pointer("pointer_button_up", event)}
          onWheel={(event) => {
            if (!canInput) return;
            event.preventDefault();
            void post({ kind: "input", input: { kind: "wheel", ...coords(event), wheelDelta: Math.max(-2400, Math.min(2400, Math.round(-event.deltaY))) } }, true);
          }}
          tabIndex={canInput ? 0 : -1}
        >
          <img
            alt="Live employee-consented attended-support view"
            className="aspect-video w-full object-contain"
            draggable={false}
            onError={() => setFrameReady(false)}
            onLoad={() => { setFrameReady(true); setFrameLoadedAt(Date.now()); }}
            src={`/api/support/sessions/${encodeURIComponent(session.id)}/frame?t=${frameNonce}`}
          />
          {!frameReady ? <div className="absolute inset-0 grid place-items-center bg-background/94 p-6 text-center text-xs text-muted-foreground">Waiting for the next native provider frame. Authorization alone never claims that screen pixels are available.</div> : null}
          <div className="pointer-events-none absolute inset-x-2 bottom-2 flex flex-wrap items-end justify-between gap-2">
            <div className="flex gap-1">{canInput ? <><StatusLabel tone="info"><MousePointer2 className="size-3" />Control</StatusLabel><StatusLabel tone="info"><Keyboard className="size-3" />Keyboard</StatusLabel></> : <StatusLabel tone="neutral"><ShieldCheck className="size-3" />View only</StatusLabel>}</div>
            {frameLoadedAt ? <span className="rounded-md bg-black/65 px-2 py-1 text-xs text-white/70">Frame received {Math.max(0, Math.round((Date.now() - frameLoadedAt) / 1000))}s ago</span> : null}
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-warning/20 bg-warning/[0.05] p-4 text-xs leading-5 text-muted-foreground"><TriangleAlert className="mr-1.5 inline size-4 text-warning" />The Agent has not reported active screen-view provider truth. Consent or session state alone never creates a screen surface.</div>
      )}

      <section className="rounded-xl border border-border/70 bg-card/45 p-3.5">
        <div className="flex items-center justify-between gap-2"><div className="flex items-center gap-2"><Gauge className="size-4 text-primary" /><strong className="text-xs">Provider capabilities</strong></div><span className="text-xs text-muted-foreground">{capabilities.length} attested</span></div>
        <div className="mt-2 flex flex-wrap gap-1.5">{capabilities.length ? capabilities.map((capability) => <StatusLabel key={capability} tone={capability === "mouse_keyboard_control" || capability === "jit_elevation_broker" ? "info" : "neutral"}>{capabilityLabels[capability]}</StatusLabel>) : <span className="text-xs text-muted-foreground">No provider capabilities reported.</span>}</div>
      </section>

      {actions.length && canItAction ? (
        <section className="rounded-xl border border-border/70 bg-card/45 p-3.5">
          <div className="flex items-center gap-2"><Wrench className="size-4 text-primary" /><div><strong className="block text-xs">Bounded IT action</strong><span className="text-xs text-muted-foreground">Only actions advertised by the Agent are selectable.</span></div></div>
          <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(12rem,.6fr)_minmax(0,1fr)]">
            <select className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs" onChange={(event) => setItAction(event.target.value as RemoteSupportItAction)} value={itAction}>{actions.map((action) => <option key={action} value={action}>{actionLabels[action]}</option>)}</select>
            <textarea className="min-h-20 resize-y rounded-lg border border-border bg-background px-2.5 py-2 text-xs leading-5 outline-none focus:border-primary/45" maxLength={1000} onChange={(event) => setReason(event.target.value)} placeholder="Case-specific reason (minimum 12 characters). Do not include credentials or secrets." value={reason} />
          </div>
          {selectedActionIsDisruptive ? <label className="mt-2 flex cursor-pointer items-start gap-2 rounded-lg border border-warning/20 bg-warning/[0.05] px-3 py-2 text-xs leading-5 text-muted-foreground"><input checked={disruptiveConfirmed} className="mt-1 accent-[var(--warning)]" onChange={(event) => setDisruptiveConfirmed(event.target.checked)} type="checkbox" /><span><strong className="text-foreground">Confirm potential interruption</strong><br />This action can interrupt the employee session or a Windows component. Queue it only when the case requires it.</span></label> : null}
          <Button className="mt-3 w-full" disabled={sending || reason.trim().length < 12 || (selectedActionIsDisruptive && !disruptiveConfirmed)} onClick={() => void runItAction()} size="sm" variant="outline"><Play />{sending ? "Queuing…" : `Queue ${actionLabels[itAction]}`}</Button>
        </section>
      ) : null}

      <div className="flex items-start gap-2 rounded-lg border border-border/60 bg-background/30 px-3 py-2 text-xs leading-5 text-muted-foreground"><Activity className="mt-0.5 size-3.5 shrink-0" />Frames and input remain inside the active employee-consent window. Pause/end revokes this surface immediately; file transfer and clipboard sharing remain disabled.</div>
    </div>
  );
}
