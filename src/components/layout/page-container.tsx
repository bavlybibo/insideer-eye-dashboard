import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export function PageContainer({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "mx-auto w-full max-w-[var(--page-max)] px-[var(--page-gutter)] py-6 sm:py-7 xl:py-8",
        className,
      )}
    >
      {children}
    </div>
  );
}
