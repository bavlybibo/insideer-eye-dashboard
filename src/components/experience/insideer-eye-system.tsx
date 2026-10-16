"use client";

import {
  ArrowRight,
  CircleAlert,
  FileWarning,
  KeyRound,
  LoaderCircle,
  PlugZap,
  RefreshCw,
  SearchX,
  ShieldCheck,
  TriangleAlert,
  WifiOff,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";

import { ObservationMark, type ObservationTone } from "@/components/experience/insideer-eye-observation";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export {
  EvidenceOriginLabel,
  EvidenceTrail,
  ObservationMark,
  RiskTrend,
} from "@/components/experience/insideer-eye-observation";
export type {
  EvidenceOrigin,
  EvidenceTrailItem,
  ObservationTone,
} from "@/components/experience/insideer-eye-observation";

export type BrandedStateKind =
  | "loading"
  | "initializing"
  | "empty"
  | "no-results"
  | "no-provider"
  | "provider"
  | "provider-degraded"
  | "data-delayed"
  | "partial-coverage"
  | "permission"
  | "agent-offline"
  | "agent-reconnecting"
  | "awaiting-approval"
  | "action-executing"
  | "action-failed"
  | "verified"
  | "incident-contained"
  | "incident-closed"
  | "search-error"
  | "integration-missing"
  | "configuration-blocked"
  | "unsupported-browser"
  | "error";

const brandedStateIcons: Record<BrandedStateKind, LucideIcon> = {
  loading: LoaderCircle,
  initializing: LoaderCircle,
  empty: FileWarning,
  "no-results": SearchX,
  "no-provider": PlugZap,
  provider: RefreshCw,
  "provider-degraded": TriangleAlert,
  "data-delayed": RefreshCw,
  "partial-coverage": FileWarning,
  permission: KeyRound,
  "agent-offline": WifiOff,
  "agent-reconnecting": RefreshCw,
  "awaiting-approval": ShieldCheck,
  "action-executing": LoaderCircle,
  "action-failed": CircleAlert,
  verified: ShieldCheck,
  "incident-contained": ShieldCheck,
  "incident-closed": ShieldCheck,
  "search-error": SearchX,
  "integration-missing": PlugZap,
  "configuration-blocked": CircleAlert,
  "unsupported-browser": TriangleAlert,
  error: CircleAlert,
};

function stateTone(kind: BrandedStateKind): ObservationTone {
  if (["error", "action-failed", "configuration-blocked"].includes(kind)) return "critical";
  if (["verified", "incident-contained", "incident-closed"].includes(kind)) return "success";
  if (["provider-degraded", "data-delayed", "partial-coverage", "awaiting-approval", "agent-offline"].includes(kind)) return "warning";
  if (["loading", "initializing", "action-executing", "agent-reconnecting"].includes(kind)) return "info";
  return "neutral";
}

export function BrandedState({
  kind,
  title,
  description,
  cause,
  impact,
  nextStep,
  freshness,
  action,
  secondaryAction,
  className,
}: {
  kind: BrandedStateKind;
  title: string;
  description: string;
  cause?: string;
  impact?: string;
  nextStep?: string;
  freshness?: string;
  action?: { label: string; href?: string; onClick?: () => void; disabled?: boolean; reason?: string };
  secondaryAction?: { label: string; href: string };
  className?: string;
}) {
  const Icon = brandedStateIcons[kind];
  const tone = stateTone(kind);
  const busy = ["loading", "initializing", "action-executing", "agent-reconnecting"].includes(kind);
  return (
    <section
      aria-busy={busy || undefined}
      className={cn("ie-state", `is-${kind}`, className)}
      role={["error", "action-failed", "configuration-blocked"].includes(kind) ? "alert" : "status"}
    >
      <div className="ie-state-visual">
        <ObservationMark tone={tone} />
        <span className="ie-state-icon"><Icon className={busy ? "ie-spin" : undefined} /></span>
      </div>
      <div className="ie-state-content">
        <h2>{title}</h2>
        <p>{description}</p>
        {cause || impact || nextStep || freshness ? (
          <dl>
            {cause ? <div><dt>Cause</dt><dd>{cause}</dd></div> : null}
            {impact ? <div><dt>Impact</dt><dd>{impact}</dd></div> : null}
            {nextStep ? <div><dt>Next step</dt><dd>{nextStep}</dd></div> : null}
            {freshness ? <div><dt>Data</dt><dd>{freshness}</dd></div> : null}
          </dl>
        ) : null}
        {action || secondaryAction ? (
          <div className="ie-state-actions">
            {action ? (
              action.href && !action.disabled ? (
                <Button asChild size="sm" variant="outline">
                  <Link href={action.href}>{action.label}<ArrowRight /></Link>
                </Button>
              ) : (
                <Button disabled={action.disabled} onClick={action.onClick} size="sm" title={action.reason} variant="outline">
                  {action.label}<ArrowRight />
                </Button>
              )
            ) : null}
            {secondaryAction ? <Button asChild size="sm" variant="ghost"><Link href={secondaryAction.href}>{secondaryAction.label}</Link></Button> : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}

export function ObservationDivider({ label, trailing }: { label: string; trailing?: ReactNode }) {
  return (
    <div className="ie-section-divider">
      <span className="ie-section-marker" aria-hidden="true" />
      <span>{label}</span>
      <span className="ie-section-line" />
      {trailing ? <div>{trailing}</div> : null}
    </div>
  );
}

export function DataTrail({
  value,
  max,
  tone = "info",
  label,
}: {
  value: number;
  max: number;
  tone?: ObservationTone;
  label: string;
}) {
  const ratio = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  return (
    <span className={cn("ie-data-trail", `is-${tone}`)} aria-label={`${label}: ${value} of ${max}`}>
      <span style={{ "--trail-ratio": ratio } as CSSProperties} />
    </span>
  );
}
