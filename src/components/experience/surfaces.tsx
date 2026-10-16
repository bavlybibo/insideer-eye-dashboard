import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

export function PageSurface({ className, ...props }: ComponentProps<"section">) {
  return (
    <section
      data-experience-surface="page"
      className={cn(
        "overflow-hidden rounded-[1.05rem] border border-[var(--border-hairline)] bg-[var(--surface-overlay)] shadow-[var(--shadow-premium)]",
        className,
      )}
      {...props}
    />
  );
}

export function Section({ className, ...props }: ComponentProps<"section">) {
  return (
    <section
      data-experience-surface="section"
      className={cn("border-t border-[var(--border-hairline)] py-6 first:border-t-0", className)}
      {...props}
    />
  );
}

export function Panel({ className, ...props }: ComponentProps<"section">) {
  return (
    <section
      data-experience-surface="panel"
      className={cn(
        "rounded-[0.9rem] border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-5 shadow-[0_1px_0_rgb(255_255_255/0.72)_inset]",
        className,
      )}
      {...props}
    />
  );
}

export function InsetPanel({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-experience-surface="inset"
      className={cn(
        "rounded-[0.8rem] border border-transparent bg-[var(--surface-quiet)] p-4",
        className,
      )}
      {...props}
    />
  );
}

export function EvidenceGroup({ className, ...props }: ComponentProps<"section">) {
  return (
    <section
      data-experience-surface="evidence"
      className={cn(
        "border-l-2 border-info/35 bg-[linear-gradient(90deg,color-mix(in_srgb,var(--info)_4%,transparent),transparent_12rem)] pl-4",
        className,
      )}
      {...props}
    />
  );
}

export function ContextRail({ className, ...props }: ComponentProps<"aside">) {
  return (
    <aside
      data-experience-surface="context-rail"
      className={cn(
        "rounded-[0.95rem] border border-[var(--border-hairline)] bg-[var(--surface-overlay)] p-5 shadow-[var(--shadow-context)] xl:sticky xl:top-[8.75rem] xl:max-h-[calc(100vh-10rem)] xl:overflow-y-auto",
        className,
      )}
      {...props}
    />
  );
}

export function MetricStrip({ className, ...props }: ComponentProps<"dl">) {
  return (
    <dl
      data-experience-surface="metric-strip"
      className={cn(
        "grid divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)] bg-[var(--surface-overlay)] sm:grid-cols-2 sm:divide-x sm:divide-y-0 xl:grid-cols-4",
        className,
      )}
      {...props}
    />
  );
}

export function InlineSurface({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-experience-surface="inline"
      className={cn(
        "rounded-[0.75rem] border border-[var(--border-hairline)] bg-[var(--surface-quiet)] px-3.5 py-3",
        className,
      )}
      {...props}
    />
  );
}
