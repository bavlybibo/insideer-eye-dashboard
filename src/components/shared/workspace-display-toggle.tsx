"use client";

import { AlignJustify, Rows3 } from "lucide-react";

import { cn } from "@/lib/utils";
import { useExperiencePreferencesStore } from "@/store/experience-preferences.store";
import { defaultWorkspaceDisplayMode } from "@/types/experience";
import type { SessionUser } from "@/types/user";

export function WorkspaceDisplayToggle({ user, className }: { user: SessionUser; className?: string }) {
  const preference = useExperiencePreferencesStore((state) => state.preferences[user.id]);
  const setDisplayMode = useExperiencePreferencesStore((state) => state.setDisplayMode);
  const mode = preference?.displayMode ?? defaultWorkspaceDisplayMode(user.role);
  const compact = mode === "compact";
  const Icon = compact ? Rows3 : AlignJustify;

  return (
    <button
      aria-label={compact ? "Switch to comfortable density" : "Switch to analyst dense mode"}
      aria-pressed={compact}
      className={cn("workspace-display-toggle", className)}
      onClick={() => setDisplayMode(user.id, compact ? "immersive" : "compact")}
      title={compact ? "Analyst Dense · switch to Comfortable" : "Comfortable · switch to Analyst Dense"}
      type="button"
    >
      <Icon aria-hidden="true" className="size-3.5" />
      <span>{compact ? "Analyst Dense" : "Comfortable"}</span>
    </button>
  );
}
