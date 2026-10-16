import * as React from "react";

import { cn } from "@/lib/utils";

export function PageHeader({
  title,
  description,
  metadata,
  actions,
  eyebrow,
  className,
}: {
  title: string;
  description?: string;
  metadata?: React.ReactNode;
  actions?: React.ReactNode;
  eyebrow?: string;
  className?: string;
}) {
  return (
    <header
      className={cn(
        "domain-header relative flex flex-col gap-5 border-b border-[var(--border-hairline)] pb-5 lg:flex-row lg:items-end lg:justify-between",
        className,
      )}
    >
      <div className="min-w-0">
        {eyebrow ? (
          <p className="mb-2 text-[12px] font-bold uppercase tracking-[0.17em] text-primary">
            {eyebrow}
          </p>
        ) : null}
        <h1 className="text-page-title max-w-[22ch] text-balance">{title}</h1>
        {description ? (
          <p className="mt-2 max-w-[var(--content-measure)] text-page-description text-muted-foreground">
            {description}
          </p>
        ) : null}
        {metadata ? (
          <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-2 text-[12.5px] text-muted-foreground">
            {metadata}
          </div>
        ) : null}
      </div>
      {actions ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2 lg:justify-end">{actions}</div>
      ) : null}
    </header>
  );
}
