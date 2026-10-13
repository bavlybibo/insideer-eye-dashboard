import * as React from "react";

import { cn } from "@/lib/utils";

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "h-11 w-full min-w-0 rounded-xl ie-outline bg-input/95 px-3.5 text-sm text-foreground shadow-[0_1px_2px_rgb(15_23_42/0.035)] outline-none transition-[border-color,box-shadow,background-color] placeholder:text-muted-foreground/80 hover:border-foreground/15 focus-visible:border-primary/55 focus-visible:bg-input focus-visible:ring-4 focus-visible:ring-primary/10 disabled:pointer-events-none disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}

export { Input };
