"use client";

import { ArrowLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { entityContext, type ContextLink } from "@/components/layout/context-navigation-model";
import { WorkspaceDisplayToggle } from "@/components/shared/workspace-display-toggle";
import { getProductAreaForPath } from "@/config/product-areas";
import { workspaceForPath } from "@/config/workspace-registry";
import { cn } from "@/lib/utils";
import type { SessionUser } from "@/types/user";

export function ContextNavigation({ user }: { user: SessionUser }) {
  const pathname = usePathname();
  const area = getProductAreaForPath(pathname);
  const entity = useMemo(() => entityContext(pathname), [pathname]);
  const workspace = workspaceForPath(pathname);
  const links: ContextLink[] = entity?.links ?? [];
  const [hash, setHash] = useState("");
  const [origin, setOrigin] = useState("");

  useEffect(() => {
    const update = () => {
      setHash(window.location.hash);
      const candidate = new URLSearchParams(window.location.search).get("origin") ?? "";
      setOrigin(candidate.startsWith("/") && !candidate.startsWith("//") ? candidate : "");
    };
    update();
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, [pathname]);

  const activeFor = (href: string, index: number) => {
    const [path, fragment] = href.split("#");
    if (fragment) return pathname === path && (hash === `#${fragment}` || (!hash && index === 0));
    return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
  };

  const identityLabel = entity?.label ?? workspace?.label ?? area.label;
  return (
    <div className="context-navigation-shell ie-divider-bottom bg-background/92 shadow-[0_12px_36px_-34px_rgb(15_23_42/0.55)] backdrop-blur-xl">
      <div className="context-navigation-layout mx-auto w-full max-w-[var(--page-max)] px-[var(--page-gutter)]">
        <div className="context-navigation-identity flex min-w-0 items-center gap-2">
          {entity ? (
            <>
              <Link className="text-xs font-medium text-muted-foreground hover:text-foreground" href={area.href ?? "/"}>
                {area.label}
              </Link>
              <ChevronRight aria-hidden="true" className="size-3.5 text-muted-foreground/55" />
              <span className="truncate text-sm font-semibold text-foreground">{identityLabel}</span>
              {origin ? (
                <Link className="context-origin-link" href={origin} title="Return to investigation origin">
                  <ArrowLeft />
                  Origin
                </Link>
              ) : null}
            </>
          ) : (
            <>
              {workspace ? (
                <>
                  <span className="text-xs font-medium text-muted-foreground">{area.label}</span>
                  <ChevronRight aria-hidden="true" className="size-3.5 text-muted-foreground/55" />
                </>
              ) : null}
              <span className="truncate text-sm font-semibold text-foreground">{workspace?.label ?? area.label}</span>
            </>
          )}
        </div>

        {links.length ? (
          <nav
            aria-label={`${identityLabel} workspace navigation`}
            className="context-more-menu context-navigation-links scrollbar-none flex min-w-0 items-center gap-1 overflow-x-auto py-2"
          >
            {links.map((link, index) => {
              const active = activeFor(link.href, index);
              return (
                <Link
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "context-navigation-link inline-flex min-h-10 shrink-0 scroll-mx-3 items-center gap-2 rounded-xl px-3.5 text-sm font-medium text-muted-foreground transition",
                    "hover:bg-accent/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70",
                    active &&
                      "bg-primary/10 text-primary shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--primary)_20%,transparent)]",
                  )}
                  href={link.href}
                  key={`${link.href}-${link.label}`}
                  title={link.description}
                >
                  <link.icon aria-hidden="true" className="size-4" />
                  {link.label}
                </Link>
              );
            })}
          </nav>
        ) : (
          <div className="context-navigation-current min-w-0 text-xs text-muted-foreground">
            {workspace?.description ?? area.description}
          </div>
        )}

        <div className="context-navigation-display flex items-center justify-end">
          <WorkspaceDisplayToggle user={user} />
        </div>
      </div>
    </div>
  );
}
