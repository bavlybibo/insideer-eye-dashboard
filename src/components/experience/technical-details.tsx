import { ChevronDown, Wrench } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export function TechnicalDetails({
  title = "Technical details",
  description,
  children,
  className,
}: {
  title?: string;
  description?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <details className={cn("group rounded-lg ie-outline bg-muted/22", className)}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 px-4 text-sm font-semibold text-foreground marker:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60">
        <Wrench className="size-4 text-muted-foreground" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          {title}
          {description ? <span className="ml-2 font-normal text-muted-foreground">{description}</span> : null}
        </span>
        <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="ie-divider-top px-4 py-4 text-sm leading-6 text-muted-foreground">{children}</div>
    </details>
  );
}
