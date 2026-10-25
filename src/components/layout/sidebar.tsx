"use client";

import {
  ChevronDown,
  ChevronLeft,
  PanelLeftClose,
  PanelLeftOpen,
  Star,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useRef } from "react";

import { useControlPlaneContext } from "@/components/providers/control-plane-context-provider";
import { Brand } from "@/components/shared/brand";
import { StatusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getNavigationGroupsForRole } from "@/config/navigation";
import { APP_VERSION } from "@/constants/app";
import { cn } from "@/lib/utils";
import { useExperiencePreferencesStore } from "@/store/experience-preferences.store";
import { useShellStore } from "@/store/shell.store";
import { defaultPersonaForRole, resolveWorkspacePersona } from "@/types/experience";
import type { NavigationItem } from "@/types/navigation";
import type { Permission } from "@/types/auth";
import type { ShellData } from "@/types/shell";
import type { SessionUser } from "@/types/user";

export function Sidebar({
  effectivePermissions,
  user,
  shell,
}: {
  effectivePermissions: readonly Permission[];
  user: SessionUser;
  shell: ShellData;
}) {
  const pathname = usePathname();
  const asideRef = useRef<HTMLElement>(null);
  const mobileCloseRef = useRef<HTMLButtonElement>(null);
  const collapsed = useShellStore((state) => state.sidebarCollapsed);
  const mobileOpen = useShellStore((state) => state.mobileSidebarOpen);
  const toggleSidebar = useShellStore((state) => state.toggleSidebar);
  const setMobileOpen = useShellStore((state) => state.setMobileSidebarOpen);
  const favoriteNavigation = useShellStore((state) => state.favoriteNavigation);
  const collapsedGroups = useShellStore((state) => state.collapsedNavigationGroups);
  const toggleFavorite = useShellStore((state) => state.toggleFavoriteNavigation);
  const toggleGroup = useShellStore((state) => state.toggleNavigationGroup);
  const { tenant, organization, environment } = useControlPlaneContext();
  const preference = useExperiencePreferencesStore((state) => state.preferences[user.id]);
  const persona = resolveWorkspacePersona(preference?.persona ?? defaultPersonaForRole(user.role), user.role);
  const moduleStates = useMemo(
    () => Object.fromEntries(shell.moduleHealth.map((item) => [item.moduleId, item.state])),
    [shell.moduleHealth],
  );
  const capabilities = useMemo(() => new Set<string>(effectivePermissions), [effectivePermissions]);
  const groups = getNavigationGroupsForRole(user.role, {
    capabilities,
    featureContext: {
      tenantId: tenant.id,
      organizationId: organization.id,
      environmentId: environment.id,
      role: user.role,
      userId: user.id,
    },
    workspacePersona: persona,
    moduleStates,
    navigationCounts: shell.navigationCounts,
  });
  const allItems = useMemo(() => groups.flatMap((group) => group.items), [groups]);
  const favoriteItems = useMemo(
    () => favoriteNavigation.flatMap((href) => allItems.filter((item) => item.href === href)),
    [allItems, favoriteNavigation],
  );
  useEffect(() => {
    if (!mobileOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    const background = [
      document.querySelector<HTMLElement>("#main-content"),
      document.querySelector<HTMLElement>(".security-topbar"),
      document.querySelector<HTMLElement>(".context-navigation-shell"),
    ].filter((element): element is HTMLElement => Boolean(element));
    const previousOverflow = document.body.style.overflow;
    background.forEach((element) => {
      element.setAttribute("inert", "");
      element.setAttribute("aria-hidden", "true");
    });
    document.body.style.overflow = "hidden";
    requestAnimationFrame(() => mobileCloseRef.current?.focus());

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setMobileOpen(false);
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = Array.from(
        asideRef.current?.querySelectorAll<HTMLElement>(
          'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])',
        ) ?? [],
      );
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      background.forEach((element) => {
        element.removeAttribute("inert");
        element.removeAttribute("aria-hidden");
      });
      document.body.style.overflow = previousOverflow;
      previous?.focus();
    };
  }, [mobileOpen, setMobileOpen]);

  return (
    <>
      {mobileOpen ? (
        <button
          aria-label="Close navigation"
          className="fixed inset-0 z-40 bg-black/45 backdrop-blur-sm lg:hidden"
          onClick={() => setMobileOpen(false)}
          type="button"
        />
      ) : null}

      <aside
        ref={asideRef}
        aria-label="Application navigation"
        className={cn(
          "security-sidebar fixed inset-y-0 left-0 z-50 flex flex-col border-r border-sidebar-border transition-[width,transform] duration-300",
          collapsed ? "lg:w-[4.5rem]" : "lg:w-[16.5rem]",
          "w-[min(20rem,calc(100vw-1.25rem))] -translate-x-full lg:translate-x-0",
          mobileOpen && "translate-x-0",
        )}
      >
        <div className="ie-sidebar-brand flex h-14 items-center justify-between border-b border-sidebar-border px-3.5">
          <Brand compact={collapsed} />
          <Button
            ref={mobileCloseRef}
            aria-label="Close navigation"
            className="lg:hidden"
            onClick={() => setMobileOpen(false)}
            size="icon-sm"
            variant="ghost"
          >
            <X />
          </Button>
        </div>

        <nav aria-label="Primary navigation" className="scrollbar-thin min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4">
          <div className="space-y-4">
            {!collapsed && favoriteItems.length ? (
              <section aria-label="Pinned workspaces" className="sidebar-sector sidebar-sector-pinned">
                <p className="sidebar-sector-label"><Star className="size-3.5" /> Pinned</p>
                <div className="space-y-1">
                  {favoriteItems.map((item) => (
                    <NavigationRow
                      active={item.href === "/" ? pathname === "/" : pathname.startsWith(item.href)}
                      collapsed={false}
                      favorite
                      item={item}
                      key={`pinned-${item.href}`}
                      onNavigate={() => setMobileOpen(false)}
                      onToggleFavorite={() => toggleFavorite(item.href)}
                    />
                  ))}
                </div>
              </section>
            ) : null}

            {groups.map((group) => {
              const groupCollapsed = !collapsed && collapsedGroups.includes(group.label);
              return (
                <section className="sidebar-sector" key={group.label}>
                  {!collapsed ? (
                    <button
                      aria-expanded={!groupCollapsed}
                      className="sidebar-sector-label min-h-10 min-w-0 w-full gap-2"
                      onClick={() => toggleGroup(group.label)}
                      title={group.label}
                      type="button"
                    >
                      <span className="min-w-0 truncate">{group.label}</span>
                      <ChevronDown className={cn("ml-auto size-3.5 transition-transform", groupCollapsed && "-rotate-90")} />
                    </button>
                  ) : null}
                  {!groupCollapsed ? (
                    <div className="space-y-1">
                      {group.items
                        .filter((item) => collapsed || !favoriteNavigation.includes(item.href))
                        .map((item) => (
                        <NavigationRow
                          active={item.href === "/" ? pathname === "/" : pathname.startsWith(item.href)}
                          collapsed={collapsed}
                          favorite={favoriteNavigation.includes(item.href)}
                          item={item}
                          key={item.href}
                          onNavigate={() => setMobileOpen(false)}
                          onToggleFavorite={() => toggleFavorite(item.href)}
                        />
                      ))}
                    </div>
                  ) : null}
                </section>
              );
            })}
          </div>
        </nav>

        <div className="ie-sidebar-footer border-t border-sidebar-border p-2.5">
          <Button
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className={cn(
              "w-full text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground",
              collapsed ? "justify-center px-0" : "justify-between",
            )}
            onClick={toggleSidebar}
            variant="ghost"
          >
            <span className="flex items-center gap-2">
              {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
              {!collapsed ? "Collapse" : null}
            </span>
            {!collapsed ? <ChevronLeft className="size-3.5" /> : null}
          </Button>
          {!collapsed ? (
            <div className="mt-2 px-3 text-[12px] text-sidebar-muted">
              <span>v{APP_VERSION}</span>
            </div>
          ) : null}
        </div>
      </aside>
    </>
  );
}

function NavigationRow({
  item,
  active,
  collapsed,
  favorite,
  onNavigate,
  onToggleFavorite,
}: {
  item: NavigationItem;
  active: boolean;
  collapsed: boolean;
  favorite: boolean;
  onNavigate: () => void;
  onToggleFavorite: () => void;
}) {
  return (
    <div className={cn("sidebar-nav-row group relative flex items-center rounded-lg", active && "sidebar-nav-active bg-sidebar-accent")}>
      <Link
        aria-label={collapsed ? item.label : undefined}
        aria-current={active ? "page" : undefined}
        className={cn(
          "sidebar-nav-item flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-xl px-3 text-sm font-medium text-sidebar-foreground/78 transition hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
          active && "text-sidebar-foreground",
          collapsed && "justify-center px-0",
        )}
        aria-disabled={item.disabled || undefined}
        href={item.href}
        onClick={(event) => {
          if (item.disabled) {
            event.preventDefault();
            return;
          }
          onNavigate();
        }}
        title={item.disabledReason ?? item.label}
      >
        <item.icon
          className={cn(
            "size-4 shrink-0 text-sidebar-muted transition group-hover:text-sidebar-foreground",
            active && "text-primary",
          )}
        />
        {!collapsed ? (
          <>
            <span className="min-w-0 flex-1 truncate">{item.label}</span>
            {item.badge ? (
              <StatusLabel className="px-1.5 py-0 text-xs" tone={item.badge.tone}>{item.badge.label}</StatusLabel>
            ) : null}
          </>
        ) : null}
        {collapsed && item.badge ? <span className="absolute right-1 top-1 size-1.5 rounded-full bg-danger" /> : null}
      </Link>
      {!collapsed ? (
        <button
          aria-label={favorite ? `Unpin ${item.label}` : `Pin ${item.label}`}
          className={cn(
            "mr-1 grid size-7 shrink-0 place-items-center rounded-md text-sidebar-muted opacity-0 transition hover:bg-sidebar-border hover:text-sidebar-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 group-hover:opacity-100",
            favorite && "text-primary opacity-100",
          )}
          onClick={onToggleFavorite}
          type="button"
        >
          <Star className={cn("size-3.5", favorite && "fill-current")} />
        </button>
      ) : null}
    </div>
  );
}
