import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

export function TextBody({ className, ...props }: ComponentProps<"p">) {
  return <p className={cn("text-[14px] leading-6 text-foreground", className)} {...props} />;
}

export function TextSecondary({ className, ...props }: ComponentProps<"p">) {
  return <p className={cn("text-[13.5px] leading-[1.55rem] text-muted-foreground", className)} {...props} />;
}

export function TextMetadata({ className, ...props }: ComponentProps<"span">) {
  return <span className={cn("text-[12.5px] leading-5 text-muted-foreground", className)} {...props} />;
}

export function TextLabel({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      className={cn(
        "text-sm font-semibold leading-5 tracking-[-0.005em] text-foreground/82",
        className,
      )}
      {...props}
    />
  );
}

export function TextEyebrow({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      className={cn(
        "text-[12px] font-bold uppercase leading-4 tracking-[0.16em] text-primary",
        className,
      )}
      {...props}
    />
  );
}

export function TextMetric({ className, ...props }: ComponentProps<"strong">) {
  return (
    <strong
      className={cn(
        "text-[clamp(1.65rem,2.3vw,2.6rem)] font-semibold leading-none tracking-[-0.045em] text-foreground",
        className,
      )}
      {...props}
    />
  );
}

export function TextTechnical({ className, ...props }: ComponentProps<"code">) {
  return (
    <code
      dir="ltr"
      className={cn(
        "rounded-md bg-muted/70 px-1.5 py-0.5 font-mono text-[12px] leading-5 text-foreground/78",
        className,
      )}
      {...props}
    />
  );
}
