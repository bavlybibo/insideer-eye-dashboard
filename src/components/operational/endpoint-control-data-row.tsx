"use client";

import { StatusLabel } from "@/components/ui/badge";

export function EndpointDataRow({
  label,
  value,
  tone,
}: {
  label: string;
  value: string | number;
  tone?: "success" | "warning" | "danger" | "info";
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-border/45 py-2.5 last:border-0">
      <span className="text-xs text-muted-foreground">{label}</span>
      {tone ? (
        <StatusLabel tone={tone}>{value}</StatusLabel>
      ) : (
        <strong className="max-w-[62%] truncate text-right text-xs" suppressHydrationWarning title={String(value)}>
          {value}
        </strong>
      )}
    </div>
  );
}
