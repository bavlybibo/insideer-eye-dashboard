"use client";

import { Bell, CheckCircle2, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";

import { StatusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { ShellNotification } from "@/types/shell";

export function NotificationCenter({
  notifications,
  attentionCount,
}: {
  notifications: ShellNotification[];
  attentionCount: number;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && open) {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    requestAnimationFrame(() => menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus());
  }, [open]);

  function handleMenuKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    if (!items.length) return;
    const index = Math.max(0, items.indexOf(document.activeElement as HTMLElement));
    if (event.key === "ArrowDown") {
      event.preventDefault();
      items[(index + 1) % items.length]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      items[(index - 1 + items.length) % items.length]?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      items.at(-1)?.focus();
    }
  }

  return (
    <div ref={rootRef} className="relative">
      <Button
        ref={triggerRef}
        aria-controls={open ? menuId : undefined}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`Open notifications${attentionCount ? `, ${attentionCount} require attention` : ""}`}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (["ArrowDown", "Enter", " "].includes(event.key) && !open) {
            event.preventDefault();
            setOpen(true);
          }
        }}
        size="icon-sm"
        variant="ghost"
      >
        <Bell />
        {attentionCount > 0 ? (
          <span aria-hidden="true" className="absolute right-1 top-1 size-2 rounded-full bg-danger ring-2 ring-topbar" />
        ) : null}
      </Button>

      {open ? (
        <div
          ref={menuRef}
          id={menuId}
          aria-label="Notifications"
          className="ie-overlay-panel absolute right-0 top-11 z-[240] w-[min(23rem,calc(100vw-1rem))] overflow-hidden rounded-2xl"
          onKeyDown={handleMenuKeyDown}
          role="menu"
        >
          <div className="flex items-center justify-between ie-divider-bottom px-4 py-3" role="presentation">
            <div>
              <p className="text-sm font-semibold">Notifications</p>
              <p className="text-xs text-muted-foreground">{attentionCount} require attention</p>
            </div>
            <StatusLabel tone={attentionCount > 0 ? "danger" : "success"}>{attentionCount} new</StatusLabel>
          </div>
          <div className="p-2" role="presentation">
            {notifications.map((item) => (
              <Link
                className="flex min-h-12 w-full gap-3 rounded-xl p-3 text-left transition hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70"
                href={item.href ?? "/alerts"}
                key={item.id ?? `${item.title}-${item.time}`}
                onClick={() => setOpen(false)}
                role="menuitem"
                tabIndex={-1}
              >
                <div className="mt-0.5 rounded-lg bg-secondary p-2">
                  {item.tone === "success" ? <CheckCircle2 className="size-4 text-success" /> : <ShieldAlert className="size-4 text-danger" />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-3">
                    <p className="truncate text-sm font-medium">{item.title}</p>
                    <span className="shrink-0 text-xs text-muted-foreground">{item.time}</span>
                  </div>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">{item.detail}</p>
                </div>
              </Link>
            ))}
          </div>
          <div className="ie-divider-top p-2" role="presentation">
            <Button asChild className="w-full" size="sm" variant="ghost">
              <Link href="/alerts" onClick={() => setOpen(false)} role="menuitem" tabIndex={-1}>Open Alert Center</Link>
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
