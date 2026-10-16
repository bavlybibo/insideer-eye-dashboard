import {
  AlertTriangle,
  Ban,
  CircleHelp,
  CircleOff,
  Clock3,
  DatabaseZap,
  LoaderCircle,
  PlugZap,
  SearchX,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";

import { DATA_AVAILABILITY } from "@/config/data-availability";
import { cn } from "@/lib/utils";
import type { DataAvailabilityState } from "@/types/data-availability";

export type DataStatePresentation = "inline" | "panel" | "overlay";

const icons: Record<DataAvailabilityState, LucideIcon> = {
  "observed-zero": SearchX,
  "no-results": SearchX,
  unknown: CircleHelp,
  "no-data-window": Clock3,
  "not-collected": CircleOff,
  "provider-unavailable": PlugZap,
  "permission-denied": Ban,
  "not-configured": DatabaseZap,
  loading: LoaderCircle,
  error: AlertTriangle,
};

export function DataState({
  state,
  title,
  description,
  action,
  nextStep,
  provenance,
  compact = false,
  presentation = "inline",
  className,
}: {
  state: DataAvailabilityState;
  title?: string;
  description?: string;
  action?: ReactNode;
  nextStep?: string;
  provenance?: string;
  compact?: boolean;
  presentation?: DataStatePresentation;
  className?: string;
}) {
  const copy = DATA_AVAILABILITY[state];
  const Icon = icons[state];
  const live = state === "loading";
  const urgent = state === "error" || state === "provider-unavailable" || state === "permission-denied";
  const centered = presentation === "panel" || presentation === "overlay";

  return (
    <section
      aria-busy={live || undefined}
      aria-live={live ? "polite" : undefined}
      className={cn(
        "ie-data-state",
        compact && "is-compact",
        urgent && "is-attention",
        centered && "is-panel",
        presentation === "overlay" && "is-overlay",
        className,
      )}
      data-state={state}
      role={urgent ? "alert" : "status"}
    >
      <span className="ie-data-state-icon" aria-hidden="true">
        <Icon className={cn("size-5", live && "animate-spin")} />
      </span>
      <div className={cn("min-w-0", centered && "max-w-2xl")}> 
        <div className={cn("flex flex-wrap items-center gap-2", centered && "justify-center")}>
          <strong className={cn("text-sm", centered && "text-base")}>{title ?? copy.label}</strong>
          <span className="ie-data-state-kind">{copy.label}</span>
        </div>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">{description ?? copy.detail}</p>
        {nextStep ? <p className="mt-2 text-sm font-medium text-foreground/80">Next: {nextStep}</p> : null}
        {provenance ? <p className="mt-2 text-xs text-muted-foreground">Source: {provenance}</p> : null}
        {action ? <div className={cn("mt-3 flex flex-wrap gap-2", centered && "justify-center")}>{action}</div> : null}
      </div>
    </section>
  );
}
