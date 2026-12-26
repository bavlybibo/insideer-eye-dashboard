"use client";

import { AlignJustify, Rows3 } from "lucide-react";

import { cn } from "@/lib/utils";
import { useExperiencePreferencesStore } from "@/store/experience-preferences.store";
import { useShellStore } from "@/store/shell.store";
import type { SessionUser } from "@/types/user";

export function WorkspaceDisplayToggle({ user, className }: { user: SessionUser; className?: string }) {
  const density = useShellStore((state) => state.interfaceDensity);
  const setDensity = useShellStore((state) => state.setInterfaceDensity);
  const setDisplayMode = useExperiencePreferencesStore((state) => state.setDisplayMode);
  const compact = density !== "comfortable";
  const label = density === "dense" ? "Dense" : compact ? "Compact" : "Comfortable";
  const Icon = compact ? Rows3 : AlignJustify;

  return (
    <button
      aria-label={compact ? "Switch to comfortable density" : "Switch to compact density"}
      aria-pressed={compact}
      className={cn("workspace-display-toggle", className)}
      onClick={() => {
        setDensity(compact ? "comfortable" : "compact");
        setDisplayMode(user.id, compact ? "immersive" : "compact");
      }}
      title={`${label} density · switch to ${compact ? "Comfortable" : "Compact"}. Dense is available in Settings.`}
      type="button"
    >
      <Icon aria-hidden="true" className="size-3.5" />
      <span>{label}</span>
    </button>
  );
}
