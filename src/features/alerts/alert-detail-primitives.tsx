import type { ReactNode } from "react";

export function AlertDetailSection({
  id,
  eyebrow,
  title,
  children,
}: {
  id: string;
  eyebrow: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={`${id}-title`} className="border-t border-border/70 py-7" id={id} tabIndex={-1}>
      <p className="text-xs font-semibold uppercase text-muted-foreground">{eyebrow}</p>
      <h2 className="mt-1 text-lg font-semibold" id={`${id}-title`}>
        {title}
      </h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

export function AlertFacts({ items }: { items: Array<{ label: string; value: ReactNode }> }) {
  return (
    <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {items.map((item) => (
        <div className="min-w-0 border-l-2 border-border pl-3" key={item.label}>
          <dt className="text-xs text-muted-foreground">{item.label}</dt>
          <dd className="mt-1 break-words text-sm font-medium">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
