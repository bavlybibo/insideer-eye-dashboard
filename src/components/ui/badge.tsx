import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const statusLabelVariants = cva(
  "ie-status-label inline-flex items-center gap-1.5 text-[12.5px] font-medium leading-5",
  {
    variants: {
      tone: {
        neutral: "text-muted-foreground",
        info: "is-info text-info",
        success: "is-success text-success",
        warning: "is-warning text-warning",
        danger: "is-danger text-danger",
      },
    },
    defaultVariants: { tone: "neutral" },
  },
);

function StatusLabel({
  className,
  tone,
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof statusLabelVariants>) {
  return <span data-tone={tone ?? "neutral"} className={cn(statusLabelVariants({ tone }), className)} {...props} />;
}

/** @deprecated Use StatusLabel. Kept only for third-party or incremental compatibility. */
const Badge = StatusLabel;
const badgeVariants = statusLabelVariants;

export { Badge, StatusLabel, badgeVariants, statusLabelVariants };
