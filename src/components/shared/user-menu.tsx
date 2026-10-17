"use client";

import { ChevronDown, LoaderCircle, LogOut, Settings, UserRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";

import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { authService } from "@/services/auth.service";
import type { Permission } from "@/types/auth";
import type { SessionUser } from "@/types/user";

export function UserMenu({
  effectivePermissions,
  user,
}: {
  effectivePermissions: readonly Permission[];
  user: SessionUser;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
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
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') ?? []);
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

  async function signOut() {
    setSigningOut(true);
    try {
      await authService.logout();
      router.replace("/login");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (["ArrowDown", "Enter", " "].includes(event.key) && !open) {
            event.preventDefault();
            setOpen(true);
          }
        }}
        className="flex min-h-10 items-center gap-2 rounded-xl p-1.5 text-left transition hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70"
        aria-label="Open user menu"
        aria-controls={open ? menuId : undefined}
        aria-expanded={open}
        aria-haspopup="menu"
      >
        <Avatar>{user.initials}</Avatar>
        <div className="hidden min-w-0 xl:block">
          <p className="max-w-36 truncate text-sm font-semibold" title={user.name}>{user.name}</p>
          <p className="max-w-36 truncate text-xs text-muted-foreground" title={user.roleLabel}>{user.roleLabel}</p>
        </div>
        <ChevronDown className="hidden size-3.5 text-muted-foreground xl:block" />
      </button>

      {open && (
        <div
          ref={menuRef}
          id={menuId}
          className="ie-overlay-panel absolute right-0 top-12 z-[240] w-[min(20rem,calc(100vw-1rem))] overflow-hidden rounded-xl p-1.5"
          role="menu"
          aria-label="User account"
          onKeyDown={handleMenuKeyDown}
        >
          <div className="px-3 py-2" role="presentation">
            <p className="truncate text-sm font-semibold" title={user.name}>{user.name}</p>
            <p className="truncate text-xs text-muted-foreground" title={user.email}>{user.email}</p>
            <p className="mt-1 truncate text-xs text-muted-foreground" title={user.department}>{user.department}</p>
          </div>
          <div className="my-1 h-px bg-border" role="separator" />
          <Button asChild variant="ghost" className="w-full justify-start" size="sm">
            <Link href="/profile" onClick={() => setOpen(false)} role="menuitem" tabIndex={-1}><UserRound /> Profile & security</Link>
          </Button>
          {effectivePermissions.includes("settings.view") ? (
            <Button asChild variant="ghost" className="w-full justify-start" size="sm">
              <Link href="/settings" onClick={() => setOpen(false)} role="menuitem" tabIndex={-1}><Settings /> Settings Center</Link>
            </Button>
          ) : null}
          <div className="my-1 h-px bg-border" role="separator" />
          <Button
            variant="ghost"
            className="w-full justify-start text-danger hover:text-danger"
            size="sm"
            onClick={signOut}
            disabled={signingOut}
            role="menuitem"
            tabIndex={-1}
          >
            {signingOut ? <LoaderCircle className="animate-spin" /> : <LogOut />}
            {signingOut ? "Signing out..." : "Sign out"}
          </Button>
        </div>
      )}
    </div>
  );
}
