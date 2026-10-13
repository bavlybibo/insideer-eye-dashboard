import type { ReactNode } from "react";

import { TextMetadata, TextMetric, TextSecondary } from "@/components/experience/typography";
import { cn } from "@/lib/utils";

export function MetricDatum({
  label,
  value,
  detail,
  className,
  valueClassName,
}: {
  label: string;
  value: ReactNode;
  detail?: ReactNode;
  className?: string;
  valueClassName?: string;
}) {
  return (
    <div className={cn("min-w-0 px-4 py-4 sm:px-5", className)}>
      <dt><TextMetadata>{label}</TextMetadata></dt>
      <dd className="mt-2"><TextMetric className={valueClassName}>{value}</TextMetric></dd>
      {detail ? <TextSecondary className="mt-1">{detail}</TextSecondary> : null}
    </div>
  );
}
