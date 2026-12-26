"use client";

import {
  Bot,
  CheckCircle2,
  ChevronDown,
  Database,
  HardDrive,
  RadioTower,
  TriangleAlert,
  UserRoundCog,
  X,
  XCircle,
} from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { OperationalTruthState, ShellData, ShellProviderState } from "@/types/shell";

const providerIcon: Record<ShellProviderState["id"], typeof Bot> = {
  identity: UserRoundCog,
  agent: RadioTower,
  device: HardDrive,
};

function providerModeLabel(provider: ShellProviderState): string {
  if (provider.state === "degraded") return "Degraded";
  if (provider.state === "awaiting-service") return "Not configured";
  if (provider.mode === "development-memory") return "Local core";
  if (provider.mode === "postgres") return "Postgres";
  return "Connected";
}

function truthLabel(state: OperationalTruthState): string {
  if (state === "live") return "Provider-backed";
  if (state === "demo") return "Not configured";
  if (state === "stale") return "Degraded";
  if (state === "not-configured") return "Setup required";
  if (state === "error") return "Provider error";
  return "Provider setup incomplete";
}

function observedLabel(value?: string): string {
  if (!value) return "Observation time unavailable";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return `Observed ${new Intl.DateTimeFormat(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(date)}`;
}

export function ProviderStatusPopover({ shell }: { shell: ShellData }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const popoverId = useId();
  const truthState = shell.operationalContext.providerState;
  const healthy = truthState === "live";
  const demo = truthState === "demo";
  const attention = truthState === "stale" || truthState === "not-configured" || truthState === "error";

  useEffect(() => {
    if (!open) return;
    requestAnimationFrame(() => closeRef.current?.focus());
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div className="relative" ref={rootRef}>
      <Button
        ref={triggerRef}
        aria-controls={open ? popoverId : undefined}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`Provider status: ${truthLabel(truthState)}`}
        className={cn(
          "provider-status-trigger hidden h-10 gap-2 rounded-lg px-2.5 text-sm sm:inline-flex",
          healthy && "border-success/25 bg-success/[0.055] text-success hover:bg-success/[0.09]",
          demo && "border-info/25 bg-info/[0.055] text-info hover:bg-info/[0.09]",
          attention && "border-warning/25 bg-warning/[0.055] text-warning hover:bg-warning/[0.09]",
        )}
        onClick={() => setOpen((value) => !value)}
        variant="outline"
      >
        {attention ? <TriangleAlert className="size-3.5" /> : <Database className="size-3.5" />}
        <span className="hidden xl:inline">{truthLabel(truthState)}</span>
        <ChevronDown className={cn("size-3 transition-transform", open && "rotate-180")} />
      </Button>

      {open ? (
        <section
          id={popoverId}
          aria-label="Provider connectivity"
          className="provider-popover ie-overlay-panel absolute right-0 top-[calc(100%+10px)] z-[240] w-[min(92vw,410px)] overflow-hidden rounded-xl"
          role="dialog"
        >
          <header className="ie-divider-bottom px-4 py-3.5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold">Provider status</p>
                <p className="mt-1 text-sm leading-5 text-muted-foreground">
                  {shell.operationalContext.providerLabel}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 text-xs font-semibold",
                    healthy ? "text-success" : demo ? "text-info" : "text-warning",
                  )}
                >
                  {healthy ? <CheckCircle2 className="size-3.5" /> : <TriangleAlert className="size-3.5" />}
                  {truthLabel(truthState)}
                </span>
                <Button
                  ref={closeRef}
                  aria-label="Close provider status"
                  onClick={() => {
                    setOpen(false);
                    triggerRef.current?.focus();
                  }}
                  size="icon-sm"
                  type="button"
                  variant="ghost"
                >
                  <X />
                </Button>
              </div>
            </div>
            <p className="mt-2 text-sm text-muted-foreground">
              {observedLabel(shell.operationalContext.observedAt)}
            </p>
          </header>

          <div className="ie-divided-list/45 px-2 py-1.5">
            {shell.providerStates.map((provider) => {
              const Icon = providerIcon[provider.id];
              const connected = provider.state === "connected";
              const providerDemo = provider.state === "demo";
              return (
                <div className="grid grid-cols-[32px_minmax(0,1fr)_auto] items-start gap-3 rounded-lg px-2.5 py-3" key={provider.id}>
                  <span className="grid size-8 place-items-center rounded-lg bg-muted/45 text-muted-foreground">
                    <Icon className="size-3.5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">{provider.label}</p>
                    <p className="mt-0.5 text-sm leading-5 text-muted-foreground">{provider.detail}</p>
                  </div>
                  <span
                    className={cn(
                      "mt-0.5 inline-flex items-center gap-1 text-sm font-semibold",
                      connected ? "text-success" : providerDemo ? "text-info" : "text-warning",
                    )}
                  >
                    {connected ? <CheckCircle2 className="size-3" /> : providerDemo ? <Database className="size-3" /> : <XCircle className="size-3" />}
                    {providerModeLabel(provider)}
                  </span>
                </div>
              );
            })}
          </div>

          <footer className="flex items-center justify-between gap-3 ie-divider-top bg-muted/15 px-4 py-3 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <Bot className="size-3.5" /> Truth states remain visible in each workspace
            </span>
            <span>{shell.serviceSummary.externalServicesConnected} connected</span>
          </footer>
        </section>
      ) : null}
    </div>
  );
}
