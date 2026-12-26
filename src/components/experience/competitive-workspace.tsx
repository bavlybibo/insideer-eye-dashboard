"use client";

import type { CSSProperties, ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

import { ObservationMark } from "@/components/experience/insideer-eye-system";
import { cn } from "@/lib/utils";

export type SignalTone = "critical" | "warning" | "info" | "success" | "neutral" | "ai";
export type WorkspaceAnatomy = "situation" | "users" | "devices" | "agents" | "incidents" | "profile" | "admin" | "generic";

export type SignalSegment = {
  id: string;
  label: string;
  value: number;
  detail?: string;
  tone: SignalTone;
};

export type TrustItem = {
  id: string;
  label: string;
  value: string | number;
  detail: string;
  tone?: SignalTone;
};

function WorkspaceSignature({ anatomy, labels }: { anatomy: WorkspaceAnatomy; labels: string[] }) {
  if (anatomy === "users") {
    return <div className="ie-workspace-signature is-users" role="img" aria-label={`Identity workflow: ${labels.join(", ")}`}><span className="ie-signature-core" /><div>{labels.map((label) => <span key={label}>{label}</span>)}</div></div>;
  }
  if (anatomy === "devices" || anatomy === "agents") {
    return <div className={cn("ie-workspace-signature is-fleet", anatomy === "agents" && "is-agents")} role="img" aria-label={`${anatomy} workflow: ${labels.join(", ")}`}>{labels.map((label, index) => <span key={label} style={{ "--signature-index": index } as CSSProperties}><i />{label}</span>)}</div>;
  }
  if (anatomy === "profile") {
    return <div className="ie-workspace-signature is-profile" role="img" aria-label={`Trust workflow: ${labels.join(", ")}`}><span className="ie-trust-arc is-a" /><span className="ie-trust-arc is-b" /><span className="ie-trust-core" /><small>{labels.join(" · ")}</small></div>;
  }
  if (anatomy === "admin") {
    return <div className="ie-workspace-signature is-admin" role="img" aria-label={`Configuration workflow: ${labels.join(", ")}`}>{labels.map((label, index) => <span key={label}><i>{index + 1}</i>{label}</span>)}</div>;
  }
  return <div className={cn("ie-workspace-signature is-runway", anatomy === "incidents" && "is-incident-runway")} role="img" aria-label={`${anatomy} workflow: ${labels.join(", ")}`}>{labels.map((label, index) => <span key={label}><i>{String(index + 1).padStart(2, "0")}</i><b>{label}</b></span>)}</div>;
}

export function CompetitiveWorkspaceHeader({
  icon: Icon,
  eyebrow,
  title,
  description,
  actions,
  meta,
  className,
  anatomy = "generic",
  operationalState,
}: {
  icon: LucideIcon;
  eyebrow: string;
  title: string;
  description: string;
  actions?: ReactNode;
  meta?: ReactNode;
  className?: string;
  anatomy?: WorkspaceAnatomy;
  operationalState?: ReactNode;
}) {
  const purpose: Record<WorkspaceAnatomy, string[]> = {
    situation: ["Change", "Decision", "Verification"],
    users: ["Identity", "Behavior", "Access"],
    devices: ["Fleet", "Exposure", "Response"],
    agents: ["Connectivity", "Rollout", "Commands"],
    incidents: ["Storyline", "Evidence", "Response"],
    profile: ["Identity", "Trust", "Recovery"],
    admin: ["Architecture", "Readiness", "Impact"],
    generic: ["Observe", "Explain", "Act"],
  };
  const tone = anatomy === "incidents" ? "warning" : anatomy === "profile" ? "success" : "info";

  return (
    <header className={cn("ie-workspace-header signature-workspace-hero", `is-${anatomy}`, className)} data-workspace-anatomy={anatomy}>
      <div className="signature-hero-atmosphere" aria-hidden="true"><span className="signature-hero-horizon" /><span className="signature-hero-grid" /><span className="signature-hero-evidence-line" /></div>
      <div className="ie-workspace-heading signature-hero-copy">
        <ObservationMark compact tone={tone} />
        <div className="min-w-0">
          <div className="ie-workspace-eyebrow"><span className="ie-workspace-icon" aria-hidden="true"><Icon /></span><span>{eyebrow}</span></div>
          <div className="ie-workspace-title-row"><h1>{title}</h1>{operationalState ? <div className="ie-workspace-operational-state">{operationalState}</div> : null}</div>
          <p className="ie-workspace-description">{description}</p>
          {meta ? <details className="analyst-workspace-meta"><summary>Source and connection details</summary><div>{meta}</div></details> : null}
        </div>
      </div>
      <div className="signature-hero-command-zone">
        <WorkspaceSignature anatomy={anatomy} labels={purpose[anatomy]} />
        {actions ? <div className="ie-workspace-actions">{actions}</div> : null}
      </div>
    </header>
  );
}

function SignalTrack({ segments, compact = false }: { segments: SignalSegment[]; compact?: boolean }) {
  const total = segments.reduce((sum, segment) => sum + Math.max(0, segment.value), 0);
  const ariaLabel = segments.map((segment) => `${segment.label}: ${segment.value}`).join(", ");

  return (
    <>
      <div className={cn("ie-signal-track", compact && "is-compact")} role="img" aria-label={ariaLabel || "No signal data available"}>
        {total > 0 ? segments.map((segment) => {
          const ratio = Math.max(0, segment.value) / total;
          return (
            <span
              className={cn("ie-signal-segment", `is-${segment.tone}`)}
              key={segment.id}
              style={{ "--signal-ratio": ratio } as CSSProperties}
              title={`${segment.label}: ${segment.value}`}
            />
          );
        }) : <span className="ie-signal-segment is-neutral" style={{ "--signal-ratio": 1 } as CSSProperties} />}
      </div>
      <div className={cn("ie-signal-legend", compact && "is-compact")}>
        {segments.map((segment) => (
          <div className="ie-signal-legend-item" key={segment.id}>
            <span className={cn("ie-signal-dot", `is-${segment.tone}`)} aria-hidden="true" />
            <span className="ie-signal-label">{segment.label}</span>
            <strong>{segment.value}</strong>
            {segment.detail ? <small>{segment.detail}</small> : null}
          </div>
        ))}
      </div>
    </>
  );
}

export function SignalSpectrum({
  title,
  description,
  segments,
  trailing,
  className,
}: {
  title: string;
  description?: string;
  segments: SignalSegment[];
  trailing?: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("ie-signal-spectrum", className)} aria-label={title}>
      <div className="ie-signal-spectrum-copy">
        <div>
          <p>Operational spectrum</p>
          <h2>{title}</h2>
          {description ? <span>{description}</span> : null}
        </div>
        {trailing ? <div>{trailing}</div> : null}
      </div>
      <SignalTrack segments={segments} />
    </section>
  );
}

export function TrustRail({ items, className }: { items: TrustItem[]; className?: string }) {
  return (
    <section className={cn("ie-trust-rail", className)}>
      {items.map((item) => (
        <article className="ie-trust-cell" data-tone={item.tone ?? "neutral"} key={item.id}>
          <span>{item.label}</span>
          <strong>{item.value}</strong>
          <p>{item.detail}</p>
        </article>
      ))}
    </section>
  );
}

function hasMeaningfulPulse(segments: SignalSegment[], items: TrustItem[]) {
  const signal = segments.some((item) => item.value > 0 && ["critical", "warning"].includes(item.tone));
  const fact = items.some((item) => ["critical", "warning"].includes(item.tone ?? "neutral"));
  return signal || fact;
}

/** Event-driven: healthy informational pulse data stays out of the fold. */
export function WorkspacePulse({
  title,
  description,
  segments,
  items,
  trailing,
  className,
  visible,
  anatomy = "generic",
}: {
  title: string;
  description?: string;
  segments: SignalSegment[];
  items: TrustItem[];
  trailing?: ReactNode;
  className?: string;
  visible?: boolean;
  anatomy?: WorkspaceAnatomy;
}) {
  const shouldShow = visible ?? hasMeaningfulPulse(segments, items);
  if (!shouldShow) return null;
  const keyFacts = items.slice(0, 3);

  return (
    <section className={cn("ie-event-pulse", `is-${anatomy}`, className)} aria-label={title}>
      <span className="ie-event-pulse-aperture" aria-hidden="true"><ObservationMark compact tone="warning" /></span>
      <div className="ie-event-pulse-main">
        <div className="ie-event-pulse-copy">
          <div>
            <p>Meaningful operational change</p>
            <h2>{title}</h2>
            {description ? <span>{description}</span> : null}
          </div>
          {trailing ? <div>{trailing}</div> : null}
        </div>
        <SignalTrack compact segments={segments} />
      </div>
      <div className="ie-event-pulse-facts">
        {keyFacts.map((item) => (
          <article data-tone={item.tone ?? "neutral"} key={item.id}>
            <span>{item.label}</span>
            <strong>{item.value}</strong>
            <p>{item.detail}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
