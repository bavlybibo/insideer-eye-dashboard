import Link from "next/link";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export type WorkspacePriorityTone = "critical" | "warning" | "info" | "success" | "neutral";

export type WorkspacePriorityItem = {
  id: string;
  label: string;
  value: ReactNode;
  detail: string;
  tone?: WorkspacePriorityTone;
  href?: string;
};

const toneClasses: Record<WorkspacePriorityTone, string> = {
  critical: "border-danger/25 bg-danger/[0.055]",
  warning: "border-warning/25 bg-warning/[0.055]",
  info: "border-primary/20 bg-primary/[0.045]",
  success: "border-success/20 bg-success/[0.045]",
  neutral: "border-border/65 bg-card/50",
};

function PriorityCell({ item }: { item: WorkspacePriorityItem }) {
  const content = (
    <>
      <span className="text-xs font-medium text-muted-foreground">{item.label}</span>
      <strong className="mt-1 block text-xl tracking-[-0.025em]">{item.value}</strong>
      <span className="mt-1 block text-xs leading-5 text-muted-foreground">{item.detail}</span>
    </>
  );
  const className = cn(
    "min-w-0 rounded-xl border p-3.5 transition-colors",
    toneClasses[item.tone ?? "neutral"],
    item.href && "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring hover:border-primary/35 hover:bg-accent/25",
  );
  return item.href ? <Link className={className} href={item.href}>{content}</Link> : <div className={className}>{content}</div>;
}

export function WorkspacePriorityStrip({
  title = "Operator priorities",
  description,
  items,
  className,
}: {
  title?: string;
  description?: string;
  items: WorkspacePriorityItem[];
  className?: string;
}) {
  return (
    <section className={cn("rounded-2xl border border-border/70 bg-card/55 p-4 sm:p-5", className)} aria-label={title}>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.13em] text-muted-foreground">{title}</p>
          {description ? <p className="mt-1 text-xs leading-5 text-muted-foreground">{description}</p> : null}
        </div>
      </div>
      <div className={cn("grid gap-2", items.length >= 4 ? "sm:grid-cols-2 xl:grid-cols-4" : items.length === 3 ? "md:grid-cols-3" : "sm:grid-cols-2")}>
        {items.map((item) => <PriorityCell item={item} key={item.id} />)}
      </div>
    </section>
  );
}

export function WorkspaceSectionHeader({
  eyebrow,
  title,
  description,
  trailing,
  className,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  trailing?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-start justify-between gap-3", className)}>
      <div className="min-w-0">
        {eyebrow ? <p className="text-xs font-semibold uppercase tracking-[0.13em] text-muted-foreground">{eyebrow}</p> : null}
        <h2 className="mt-1 text-sm font-semibold">{title}</h2>
        {description ? <p className="mt-1 max-w-3xl text-xs leading-5 text-muted-foreground">{description}</p> : null}
      </div>
      {trailing ? <div className="shrink-0">{trailing}</div> : null}
    </div>
  );
}
