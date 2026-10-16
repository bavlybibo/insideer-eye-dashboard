import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export type ElasticWorkspaceVariant =
  | "queue-primary-context"
  | "table-detail"
  | "investigation";

export function ElasticWorkspace({
  children,
  variant,
  className,
  ariaLabel,
}: {
  children: ReactNode;
  variant: ElasticWorkspaceVariant;
  className?: string;
  ariaLabel?: string;
}) {
  return (
    <section
      aria-label={ariaLabel}
      className={cn("ie-elastic-workspace", className)}
      data-elastic-workspace={variant}
    >
      {children}
    </section>
  );
}

export function ElasticPane({
  children,
  role,
  className,
}: {
  children: ReactNode;
  role: "queue" | "primary" | "context" | "table" | "detail";
  className?: string;
}) {
  return (
    <div className={cn("ie-elastic-pane", className)} data-elastic-pane={role}>
      {children}
    </div>
  );
}
