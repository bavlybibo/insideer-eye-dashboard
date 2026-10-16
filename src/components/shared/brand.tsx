import { APP_NAME, APP_TAGLINE } from "@/constants/app";

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <div className="iris-mark" aria-hidden="true">
        <span className="iris-mark-orbit iris-mark-orbit-a" />
        <span className="iris-mark-core" />
      </div>
      {!compact ? (
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold tracking-[0.15em] text-sidebar-foreground">
            {APP_NAME.toUpperCase()}
          </p>
          <p className="mt-1 truncate text-sm tracking-[0.025em] text-sidebar-muted">{APP_TAGLINE}</p>
        </div>
      ) : null}
    </div>
  );
}
