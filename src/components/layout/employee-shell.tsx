"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMemo, type ReactNode } from "react";

import { Brand } from "@/components/shared/brand";
import { UserMenu } from "@/components/shared/user-menu";
import { getNavigationGroupsForRole } from "@/config/navigation";
import { cn } from "@/lib/utils";
import type { Permission } from "@/types/auth";
import type { SessionUser } from "@/types/user";

export function EmployeeShell({
  children,
  effectivePermissions,
  user,
}: {
  children: ReactNode;
  effectivePermissions: readonly Permission[];
  user: SessionUser;
}) {
  const pathname = usePathname();
  const capabilities = useMemo(() => new Set<string>(effectivePermissions), [effectivePermissions]);
  const navigation = getNavigationGroupsForRole("employee", { capabilities }).flatMap((group) => group.items);

  return (
    <div className="employee-shell min-h-dvh bg-background text-foreground" data-shell-role="employee">
      <a
        className="fixed left-4 top-3 z-[300] -translate-y-[200%] rounded-xl bg-primary px-4 py-3 font-bold text-primary-foreground shadow-2xl transition-transform focus:translate-y-0 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
        href="#main-content"
      >
        Skip to main content
      </a>

      <header className="sticky top-0 z-40 border-b border-border/70 bg-background/94 backdrop-blur-xl">
        <div className="mx-auto flex min-h-16 w-full max-w-[var(--page-max)] items-center gap-4 px-[var(--page-gutter)]">
          <div className="flex min-w-0 items-center gap-3">
            <Brand />
            <span className="hidden h-5 w-px bg-border sm:block" aria-hidden="true" />
            <div className="hidden min-w-0 sm:block">
              <p className="text-sm font-semibold">Employee portal</p>
              <p className="text-xs text-muted-foreground">Your account and security context</p>
            </div>
          </div>

          <nav aria-label="Employee navigation" className="ml-auto hidden items-center gap-1 md:flex">
            {navigation.map((item) => {
              const active = item.href === "/" ? pathname === "/" : pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "inline-flex min-h-10 items-center gap-2 rounded-xl px-3.5 text-sm font-medium text-muted-foreground transition hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70",
                    active && "bg-accent text-foreground",
                  )}
                  href={item.href}
                  key={item.href}
                >
                  <item.icon className="size-4" aria-hidden="true" />
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <UserMenu effectivePermissions={effectivePermissions} user={user} />
        </div>

        <nav aria-label="Employee mobile navigation" className="scrollbar-none flex overflow-x-auto border-t border-border/50 px-[var(--page-gutter)] py-2 md:hidden">
          <div className="mx-auto flex w-full max-w-[var(--page-max)] gap-1">
            {navigation.map((item) => {
              const active = item.href === "/" ? pathname === "/" : pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "inline-flex min-h-10 shrink-0 items-center gap-2 rounded-xl px-3 text-sm font-medium text-muted-foreground transition hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70",
                    active && "bg-accent text-foreground",
                  )}
                  href={item.href}
                  key={item.href}
                >
                  <item.icon className="size-4" aria-hidden="true" />
                  {item.label}
                </Link>
              );
            })}
          </div>
        </nav>
      </header>

      <main className="relative min-h-0 flex-1" id="main-content" tabIndex={-1}>
        {children}
      </main>
    </div>
  );
}
