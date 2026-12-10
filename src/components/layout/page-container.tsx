import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export function PageContainer({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "analyst-page mx-auto min-w-0 w-full max-w-[var(--page-max)] px-[var(--page-gutter)] py-5 sm:py-6",
        className,
      )}
    >
      {children}
    </div>
  );
}
