"use client";

import { X } from "lucide-react";
import * as React from "react";
import { createPortal } from "react-dom";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type DrawerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
  level?: "peek" | "focus" | "investigation";
  eyebrow?: string;
};

const focusableSelector = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

export function Drawer({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  className,
  level = "focus",
  eyebrow,
}: DrawerProps) {
  const titleId = React.useId();
  const descriptionId = React.useId();
  const panelRef = React.useRef<HTMLElement>(null);
  const closeButtonRef = React.useRef<HTMLButtonElement>(null);
  const onOpenChangeRef = React.useRef(onOpenChange);

  React.useEffect(() => {
    onOpenChangeRef.current = onOpenChange;
  }, [onOpenChange]);

  React.useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const appContent = document.querySelector<HTMLElement>("[data-app-shell-content]");
    const previousOverflow = document.body.style.overflow;
    appContent?.setAttribute("inert", "");
    appContent?.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "hidden";
    const frame = requestAnimationFrame(() => closeButtonRef.current?.focus());
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onOpenChangeRef.current(false);
        return;
      }
      if (event.key !== "Tab") return;

      const focusable = Array.from(
        panelRef.current?.querySelectorAll<HTMLElement>(focusableSelector) ?? [],
      ).filter((element) => !element.hasAttribute("aria-hidden"));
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

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("keydown", handleKeyDown);
      appContent?.removeAttribute("inert");
      appContent?.removeAttribute("aria-hidden");
      document.body.style.overflow = previousOverflow;
      previous?.focus();
    };
  }, [open]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-[150]" role="presentation">
      <button
        aria-label="Close panel"
        className="absolute inset-0 bg-black/52 backdrop-blur-[4px]"
        onClick={() => onOpenChange(false)}
        type="button"
      />
      <aside
        ref={panelRef}
        aria-describedby={description ? descriptionId : undefined}
        aria-labelledby={titleId}
        aria-modal="true"
        className={cn(
          "reality-drawer reality-drawer-spatial absolute bottom-3 right-3 top-3 flex w-[calc(100%-1.5rem)] flex-col overflow-hidden ie-outline bg-background shadow-2xl sm:w-full",
          className,
        )}
        data-drawer-level={level}
        role="dialog"
      >
        <header className="flex items-start justify-between gap-4 ie-divider-bottom px-6 py-5">
          <div>
            {eyebrow ? <p className="workspace-stage-eyebrow mb-1">{eyebrow}</p> : null}
            <h2 id={titleId} className="text-lg font-semibold tracking-tight">
              {title}
            </h2>
            {description ? (
              <p id={descriptionId} className="mt-1 text-sm leading-6 text-muted-foreground">
                {description}
              </p>
            ) : null}
          </div>
          <Button
            ref={closeButtonRef}
            aria-label="Close"
            onClick={() => onOpenChange(false)}
            size="icon-sm"
            type="button"
            variant="ghost"
          >
            <X />
          </Button>
        </header>
        <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer ? <footer className="ie-divider-top px-6 py-4">{footer}</footer> : null}
      </aside>
    </div>,
    document.body,
  );
}
