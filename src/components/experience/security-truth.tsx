import {
  AlertTriangle,
  ArrowDown,
  CheckCircle2,
  CircleDashed,
  Clock3,
  FileCheck2,
  Link2,
  ShieldCheck,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";

import { StatusLabel } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export type SecurityTruthState = "verified" | "info" | "warning" | "danger" | "unavailable" | "simulated";

const stateTone = {
  verified: "success",
  info: "info",
  warning: "warning",
  danger: "danger",
  unavailable: "neutral",
  simulated: "info",
} as const;

export type TruthItem = {
  label: string;
  value: ReactNode;
  state: SecurityTruthState;
  detail?: string;
};

export function TruthBar({ items, label = "Security truth" }: { items: TruthItem[]; label?: string }) {
  return (
    <section aria-label={label} className="ie-truth-bar" data-testid="truth-bar">
      {items.map((item) => (
        <div className="ie-truth-item" data-truth-state={item.state} key={item.label} title={item.detail}>
          <span>{item.label}</span>
          <strong>{item.value}</strong>
        </div>
      ))}
    </section>
  );
}

export type TimeTruthFact = { label: string; value: ReactNode };

export function DualTimeTruth({
  detection,
  current,
}: {
  detection: { observedAt?: string; state: SecurityTruthState; facts: TimeTruthFact[] };
  current: { observedAt?: string; state: SecurityTruthState; facts: TimeTruthFact[] };
}) {
  return (
    <section aria-label="Detection-time and current truth" className="ie-dual-time" data-testid="dual-time-truth">
      <TimeTruthPanel icon={Clock3} label="At detection" {...detection} />
      <div aria-hidden="true" className="ie-dual-time-divider">
        <ArrowDown />
        <span>Time changed, evidence did not</span>
      </div>
      <TimeTruthPanel icon={ShieldCheck} label="Now" {...current} />
    </section>
  );
}

function TimeTruthPanel({
  label,
  observedAt,
  state,
  facts,
  icon: Icon,
}: {
  label: string;
  observedAt?: string;
  state: SecurityTruthState;
  facts: TimeTruthFact[];
  icon: LucideIcon;
}) {
  return (
    <div className="ie-time-truth-panel" data-truth-state={state}>
      <header>
        <span>
          <Icon />
          {label}
        </span>
        <StatusLabel tone={stateTone[state]}>{state.replaceAll("_", " ")}</StatusLabel>
      </header>
      <dl>
        {facts.map((fact) => (
          <div key={fact.label}>
            <dt>{fact.label}</dt>
            <dd>{fact.value}</dd>
          </div>
        ))}
      </dl>
      <time>{observedAt ? new Date(observedAt).toLocaleString() : "Observation time unavailable"}</time>
    </div>
  );
}

export type ProvenanceStep = {
  label: string;
  value: ReactNode;
  state?: "verified" | "present" | "missing";
};

export function EvidenceProvenance({ steps }: { steps: ProvenanceStep[] }) {
  return (
    <ol aria-label="Evidence provenance" className="ie-provenance-spine" data-testid="evidence-provenance">
      {steps.map((step, index) => (
        <li data-provenance-state={step.state ?? "present"} key={`${step.label}-${index}`}>
          <span aria-hidden="true" className="ie-provenance-node">
            {step.state === "missing" ? <CircleDashed /> : step.state === "verified" ? <FileCheck2 /> : <Link2 />}
          </span>
          <div>
            <span>{step.label}</span>
            <strong>{step.value}</strong>
          </div>
        </li>
      ))}
    </ol>
  );
}

export type ReadinessCheck = {
  label: string;
  state: "pass" | "block" | "pending" | "unverified";
  detail: string;
};

export type ReadinessStatus = "READY" | "BLOCKED" | "APPROVAL REQUIRED" | "STALE TARGET" | "UNVERIFIED";

export function ResponseReadiness({ status, checks }: { status: ReadinessStatus; checks: ReadinessCheck[] }) {
  const tone =
    status === "READY" ? "success" : status === "BLOCKED" || status === "STALE TARGET" ? "danger" : "warning";
  return (
    <section
      aria-labelledby="response-readiness-title"
      className="ie-response-readiness"
      data-testid="response-readiness"
    >
      <header>
        <div>
          <span>Response readiness</span>
          <strong id="response-readiness-title">Preflight authority</strong>
        </div>
        <StatusLabel tone={tone}>{status}</StatusLabel>
      </header>
      <ul>
        {checks.map((check) => {
          const Icon = check.state === "pass" ? CheckCircle2 : check.state === "block" ? XCircle : AlertTriangle;
          return (
            <li data-readiness-state={check.state} key={check.label}>
              <Icon aria-hidden="true" />
              <span>
                <strong>{check.label}</strong>
                <small>{check.detail}</small>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function DecisionStrip({
  label,
  title,
  description,
  tone = "info",
  actions,
}: {
  label: string;
  title: string;
  description: string;
  tone?: SecurityTruthState;
  actions?: ReactNode;
}) {
  return (
    <section className="ie-decision-strip" data-decision-tone={tone} data-testid="decision-strip">
      <div>
        <span>{label}</span>
        <h2>{title}</h2>
        <p>{description}</p>
      </div>
      {actions ? <div className="ie-decision-actions">{actions}</div> : null}
    </section>
  );
}

export function ContextRail({
  title,
  eyebrow,
  children,
  className,
}: {
  title: string;
  eyebrow: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <aside aria-label={`${title} context`} className={cn("ie-context-rail", className)} data-testid="context-rail">
      <header>
        <span>{eyebrow}</span>
        <h2>{title}</h2>
      </header>
      {children}
    </aside>
  );
}

export function ForensicDepth({
  summary,
  children,
  open = false,
}: {
  summary: string;
  children: ReactNode;
  open?: boolean;
}) {
  return (
    <details className="ie-forensic-depth" data-testid="forensic-depth" open={open}>
      <summary>
        {summary}
        <span>Level 3 · raw / forensic</span>
      </summary>
      <div>{children}</div>
    </details>
  );
}
