"use client";

import { cn } from "@/lib/utils";

export type ObservationTone =
  | "critical"
  | "warning"
  | "info"
  | "success"
  | "neutral"
  | "ai";

/**
 * Product-owned abstract mark representing observation, evidence intersection,
 * an observed entity, and verification completion.
 */
export function ObservationMark({
  tone = "info",
  compact = false,
  className,
}: {
  tone?: ObservationTone;
  compact?: boolean;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "ie-aperture",
        compact && "is-compact",
        `is-${tone}`,
        className,
      )}
    >
      <svg viewBox="0 0 48 48" focusable="false">
        <path
          className="ie-aperture-arc ie-aperture-arc-primary"
          d="M7.8 27.6C10.9 17.2 20.2 10.5 31 11.8c4.2.5 7.8 2.2 10.6 4.8"
        />
        <path
          className="ie-aperture-arc ie-aperture-arc-verify"
          d="M40.6 20.2c-2.6 9.3-11.1 15.7-21 14.8-5-.5-9.3-2.7-12.3-6.1"
        />
        <path
          className="ie-aperture-trail"
          d="M13 35.4 20.1 28l8.2-8.1L41 7.8"
        />
        <circle className="ie-aperture-node" cx="24" cy="24" r="4.25" />
        <circle className="ie-aperture-proof" cx="41" cy="7.8" r="2.35" />
      </svg>
    </span>
  );
}

export type EvidenceOrigin =
  | "observed"
  | "rule"
  | "policy"
  | "ai"
  | "analyst"
  | "provider";

export type EvidenceTrailItem = {
  id: string;
  stage: string;
  label: string;
  detail: string;
  tone: ObservationTone;
  source?: string;
  time?: string;
  state?: "observed" | "inferred" | "confirmed" | "verified" | "pending";
  origin?: EvidenceOrigin;
};

export function EvidenceOriginLabel({ origin }: { origin: EvidenceOrigin }) {
  const labels: Record<EvidenceOrigin, string> = {
    observed: "Observed fact",
    rule: "Rule detected",
    policy: "Policy violated",
    ai: "Inferred",
    analyst: "Analyst confirmed",
    provider: "Provider verified",
  };

  return (
    <span className={cn("ie-origin-label", `is-${origin}`)}>
      {labels[origin]}
    </span>
  );
}

export function EvidenceTrail({
  items,
  title = "Evidence trail",
  description,
  className,
  compact = false,
}: {
  items: EvidenceTrailItem[];
  title?: string;
  description?: string;
  className?: string;
  compact?: boolean;
}) {
  return (
    <section
      className={cn(
        "ie-evidence-trail",
        compact && "is-compact",
        className,
      )}
      aria-label={title}
    >
      <header className="ie-evidence-trail-header">
        <div>
          <p>Observation to verified response</p>
          <h2>{title}</h2>
          {description ? <span>{description}</span> : null}
        </div>
        <ObservationMark compact tone="info" />
      </header>
      <ol className="ie-evidence-trail-list">
        {items.map((item, index) => (
          <li
            className={cn("ie-evidence-step", `is-${item.tone}`)}
            key={item.id}
          >
            <span className="ie-evidence-index" aria-hidden="true">
              {String(index + 1).padStart(2, "0")}
            </span>
            <span className="ie-evidence-node" aria-hidden="true" />
            <div className="ie-evidence-copy">
              <div className="ie-evidence-stage-row">
                <span>{item.stage}</span>
                {item.origin ? (
                  <EvidenceOriginLabel origin={item.origin} />
                ) : item.state ? (
                  <small>{item.state}</small>
                ) : null}
              </div>
              <strong>{item.label}</strong>
              <p>{item.detail}</p>
              {item.source || item.time ? (
                <footer>
                  {item.source ? <span>Source: {item.source}</span> : null}
                  {item.time ? <time>{item.time}</time> : null}
                </footer>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function RiskTrend({
  values,
  label,
  current,
  tone = "warning",
  detail,
  className,
}: {
  values: number[];
  label: string;
  current: string | number;
  tone?: ObservationTone;
  detail?: string;
  className?: string;
}) {
  const normalized = values.length ? values : [0, 0];
  const min = Math.min(...normalized);
  const max = Math.max(...normalized);
  const range = Math.max(1, max - min);
  const points = normalized
    .map((value, index) => {
      const x =
        normalized.length === 1
          ? 50
          : (index / (normalized.length - 1)) * 100;
      const y = 34 - ((value - min) / range) * 27;
      return `${x},${y}`;
    })
    .join(" ");
  const finalPoint = points.split(" ").at(-1)?.split(",") ?? ["100", "19"];

  return (
    <article className={cn("ie-risk-trend", `is-${tone}`, className)}>
      <div>
        <span>{label}</span>
        <strong>{current}</strong>
        {detail ? <p>{detail}</p> : null}
      </div>
      <svg
        aria-label={`${label} trend`}
        preserveAspectRatio="none"
        role="img"
        viewBox="0 0 100 38"
      >
        <polyline
          className="ie-risk-trend-area"
          points={`0,38 ${points} 100,38`}
        />
        <polyline className="ie-risk-trend-line" points={points} />
        <circle cx={finalPoint[0]} cy={finalPoint[1]} r="2.2" />
      </svg>
    </article>
  );
}
