"use client";

import { Check, ChevronDown, Server } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { useControlPlaneContext } from "@/components/providers/control-plane-context-provider";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function EnvironmentSelector() {
  const [open, setOpen] = useState(false);
  const { environment, environments, setEnvironment } = useControlPlaneContext();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const listboxId = useId();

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
    const selectedIndex = Math.max(0, environments.findIndex((item) => item.id === environment.id));
    requestAnimationFrame(() => optionRefs.current[selectedIndex]?.focus());
  }, [environment.id, environments, open]);

  function moveFocus(currentIndex: number, delta: number) {
    const next = (currentIndex + delta + environments.length) % environments.length;
    optionRefs.current[next]?.focus();
  }

  return (
    <div ref={rootRef} className="relative">
      <Button
        ref={triggerRef}
        variant="ghost"
        size="sm"
        className="environment-trigger max-w-48 justify-between"
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key) && !open) {
            event.preventDefault();
            setOpen(true);
          }
        }}
        aria-controls={open ? listboxId : undefined}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Environment: ${environment.name}`}
      >
        <Server className="text-success" />
        <span className="environment-trigger-label truncate">{environment.name}</span>
        <ChevronDown className="environment-trigger-chevron size-3.5 text-muted-foreground" />
      </Button>

      {open && (
        <div
          id={listboxId}
          role="listbox"
          aria-label="Environment"
          className="ie-overlay-panel absolute right-0 top-11 z-[240] w-64 rounded-xl p-1.5"
        >
          {environments.map((item, index) => (
            <button
              key={item.id}
              ref={(element) => { optionRefs.current[index] = element; }}
              type="button"
              role="option"
              aria-selected={item.id === environment.id}
              onClick={() => {
                setEnvironment(item.id);
                setOpen(false);
                triggerRef.current?.focus();
              }}
              onKeyDown={(event) => {
                if (event.key === "ArrowDown") { event.preventDefault(); moveFocus(index, 1); }
                if (event.key === "ArrowUp") { event.preventDefault(); moveFocus(index, -1); }
                if (event.key === "Home") { event.preventDefault(); optionRefs.current[0]?.focus(); }
                if (event.key === "End") { event.preventDefault(); optionRefs.current.at(-1)?.focus(); }
              }}
              className={cn(
                "flex min-h-12 w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm text-muted-foreground transition hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70",
                item.id === environment.id && "bg-accent text-foreground",
              )}
            >
              <span>
                <span className="block text-foreground">{item.name}</span>
                <span className="text-xs capitalize text-muted-foreground">{item.kind}</span>
              </span>
              {item.id === environment.id && <Check className="size-4 text-primary" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
