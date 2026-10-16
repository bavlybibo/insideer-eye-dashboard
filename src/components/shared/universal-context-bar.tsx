"use client";

import { BriefcaseBusiness, Clock3, Database, Layers3, UserRound } from "lucide-react";

import { useControlPlaneContext } from "@/components/providers/control-plane-context-provider";
import { StatusLabel } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export function UniversalContextBar({
  scope,
  owner,
  timeRange = "Last 24 hours",
  timeRangeOptions,
  onTimeRangeChange,
  freshness,
  source,
  status = "current",
  className,
}: {
  scope: string;
  owner?: string;
  timeRange?: string;
  timeRangeOptions?: string[];
  onTimeRangeChange?: (value: string) => void;
  freshness: string;
  source: string;
  status?: "current" | "stale" | "demo";
  className?: string;
}) {
  const { environment } = useControlPlaneContext();

  return (
    <section
      aria-label="Workspace context"
      className={cn(
        "context-orbit mt-4 flex flex-col gap-2 rounded-[0.8rem] border border-[var(--border-hairline)] bg-[var(--surface-overlay)] px-3.5 py-2.5 shadow-[0_12px_32px_-30px_rgb(15_23_42/0.46)] backdrop-blur-xl lg:flex-row lg:items-center lg:justify-between",
        className,
      )}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[12.5px]">
        <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
          <Layers3 className="size-3.5 text-primary" />
          <span>{environment.name}</span>
        </span>
        <span aria-hidden="true" className="text-border-strong">/</span>
        <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-foreground/85">
          <BriefcaseBusiness className="size-3.5 text-muted-foreground" />
          <span className="truncate">{scope}</span>
        </span>
        {owner ? (
          <>
            <span aria-hidden="true" className="text-border-strong">/</span>
            <span className="inline-flex items-center gap-1.5 text-muted-foreground">
              <UserRound className="size-3.5" /> Owner: {owner}
            </span>
          </>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-muted-foreground">
        <label className="inline-flex items-center gap-1.5">
          <Clock3 className="size-3.5" />
          {timeRangeOptions && onTimeRangeChange ? (
            <select
              aria-label="Workspace time range"
              className="rounded-md bg-transparent px-1 py-0.5 text-[12.5px] text-muted-foreground outline-none focus-visible:shadow-[var(--focus-outline)]"
              onChange={(event) => onTimeRangeChange(event.target.value)}
              value={timeRange}
            >
              {timeRangeOptions.map((option) => <option key={option}>{option}</option>)}
            </select>
          ) : (
            <span>{timeRange}</span>
          )}
        </label>
        <span className="hidden h-3.5 w-px bg-border sm:block" />
        <span>Updated {freshness}</span>
        <StatusLabel tone={status === "stale" ? "warning" : status === "demo" ? "info" : "success"}>
          <Database className="size-3" /> {source}
        </StatusLabel>
      </div>
    </section>
  );
}
