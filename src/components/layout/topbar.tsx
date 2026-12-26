"use client";

import { Menu, ScanSearch } from "lucide-react";

import { EnvironmentSelector } from "@/components/shared/environment-selector";
import { NotificationCenter } from "@/components/shared/notification-center";
import { ProviderStatusPopover } from "@/components/shared/provider-status-popover";
import { UserMenu } from "@/components/shared/user-menu";
import { Button } from "@/components/ui/button";
import { getOperatorSearchCopy } from "@/config/navigation";
import { useShellStore } from "@/store/shell.store";
import type { Permission } from "@/types/auth";
import type { ShellData } from "@/types/shell";
import type { SessionUser } from "@/types/user";

export function Topbar({
  effectivePermissions,
  user,
  shell,
}: {
  effectivePermissions: readonly Permission[];
  user: SessionUser;
  shell: ShellData;
}) {
  const setMobileOpen = useShellStore((state) => state.setMobileSidebarOpen);
  const setCommandOpen = useShellStore((state) => state.setCommandMenuOpen);
  const showProviderProblem = shell.operationalContext.providerState !== "live";
  const searchCopy = getOperatorSearchCopy(user.role);

  return (
    <header className="security-topbar sticky top-0 z-30 ie-divider-bottom bg-topbar/90 shadow-[0_12px_40px_-38px_rgb(15_23_42/0.7)] backdrop-blur-2xl">
      <div className="flex min-h-14 items-center gap-3 px-4 sm:px-5 xl:px-6">
        <Button
          aria-label="Open navigation"
          className="lg:hidden"
          onClick={() => setMobileOpen(true)}
          size="icon-sm"
          variant="ghost"
        >
          <Menu />
        </Button>

        <button
          aria-label="Open operating command palette"
          className="reality-search group flex h-10 min-w-0 max-w-[820px] flex-1 items-center gap-3 rounded-xl px-4 text-left text-sm text-muted-foreground transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
          onClick={() => setCommandOpen(true)}
          type="button"
        >
          <ScanSearch className="size-4 shrink-0 text-primary" />
          <span className="truncate"><span className="hidden lg:inline">Search: </span>{searchCopy}</span>
          <kbd className="ml-auto hidden shrink-0 whitespace-nowrap bg-background/80 px-2 py-1 font-mono text-[12.5px] text-muted-foreground sm:block">
            Ctrl K
          </kbd>
        </button>

        <div className="ml-auto flex items-center gap-1 sm:gap-1.5">
          {showProviderProblem ? <ProviderStatusPopover shell={shell} /> : null}
          <EnvironmentSelector />
          <NotificationCenter notifications={shell.notifications} attentionCount={shell.attentionCount} />
          <UserMenu effectivePermissions={effectivePermissions} user={user} />
        </div>
      </div>
    </header>
  );
}
