import * as React from "react";

import { cn } from "@/lib/utils";

export function Select({ className, ...props }: React.ComponentProps<"select">) {
  return (
    <select
      data-ui-select="true"
      className={cn(
        "h-11 rounded-xl ie-outline bg-input/95 px-3.5 text-sm text-foreground shadow-[0_1px_2px_rgb(15_23_42/0.035)] outline-none transition-[border-color,box-shadow,background-color] hover:border-foreground/15 focus-visible:border-primary/55 focus-visible:ring-4 focus-visible:ring-primary/10 disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}
