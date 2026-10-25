"use client";

import { Focus, LayoutDashboard, ScanSearch } from "lucide-react";

import { cn } from "@/lib/utils";

export type WorkspaceMode = "overview" | "focus" | "investigate";

const options: Array<{
  value: WorkspaceMode;
  label: string;
  description: string;
  icon: typeof LayoutDashboard;
}> = [
  {
    value: "overview",
    label: "Overview",
    description: "Full operating context",
    icon: LayoutDashboard,
  },
  {
    value: "focus",
    label: "Focus",
    description: "Selected entity and decisions",
    icon: Focus,
  },
  {
    value: "investigate",
    label: "Investigate",
    description: "Evidence, time and relationships",
    icon: ScanSearch,
  },
];

export function WorkspaceModeSwitcher({
  value,
  onChange,
  className,
  compact = false,
  ariaLabel = "Workspace operating mode",
}: {
  value: WorkspaceMode;
  onChange: (value: WorkspaceMode) => void;
  className?: string;
  compact?: boolean;
  ariaLabel?: string;
}) {
  return (
    <div
      aria-label={ariaLabel}
      className={cn("workspace-mode-switcher", compact && "workspace-mode-switcher-compact", className)}
      role="group"
    >
      {options.map((option) => {
        const active = value === option.value;
        const Icon = option.icon;
        return (
          <button
            aria-pressed={active}
            className={cn("workspace-mode-option", active && "workspace-mode-option-active")}
            key={option.value}
            onClick={() => onChange(option.value)}
            title={compact ? option.description : undefined}
            type="button"
          >
            <Icon aria-hidden="true" className="size-3.5 shrink-0" />
            <span className="min-w-0 text-left">
              <span className="block text-sm font-semibold">{option.label}</span>
              {!compact ? (
                <span className="hidden text-sm text-muted-foreground xl:block">
                  {option.description}
                </span>
              ) : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}
