"use client";

import type { CSSProperties } from "react";

import { cn } from "@/lib/utils";
import type { AgentRuntimeTruthState } from "@/types/agent-control-plane";

export function AgentTruthRibbon({
  truthState,
  providerMode,
  freshness,
  compact = false,
}: {
  truthState: AgentRuntimeTruthState;
  providerMode: string;
  freshness?: string;
  compact?: boolean;
}) {
  return (
    <div className={cn("agent-truth-ribbon flex items-center gap-2.5 rounded-xl ie-outline bg-card/90 px-3 py-2 shadow-sm backdrop-blur", compact && "agent-truth-ribbon-compact min-w-0 px-2.5 py-1.5")}>
      <span className="agent-truth-ribbon-marker" data-truth={truthState} aria-hidden="true" />
      <div className="min-w-0">
        <p className="agent-truth-ribbon-title">{truthState.replaceAll("_", " ")}</p>
        <p className="agent-truth-ribbon-meta">
          {providerMode}
          {freshness ? ` · ${freshness}` : ""}
        </p>
      </div>
    </div>
  );
}

export function AgentHealthRing({
  value,
  label = "Health",
  size = "large",
}: {
  value: number;
  label?: string;
  size?: "small" | "large";
}) {
  const normalized = Math.max(0, Math.min(100, Math.round(value)));
  const tone = normalized >= 80 ? "healthy" : normalized >= 55 ? "attention" : "critical";
  return (
    <div
      className={cn("agent-health-ring", size === "small" && "agent-health-ring-small")}
      data-tone={tone}
      style={{ "--agent-health-value": `${normalized}%` } as CSSProperties}
      role="img"
      aria-label={`${label}: ${normalized} out of 100`}
    >
      <div className="agent-health-ring-inner">
        <strong>{normalized}</strong>
        <span>{label}</span>
      </div>
    </div>
  );
}

