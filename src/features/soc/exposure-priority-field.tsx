import { AlertTriangle, CheckCircle2, CircleDashed, ShieldCheck } from "lucide-react";
import Link from "next/link";

import { ForensicDepth } from "@/components/experience/security-truth";
import { StatusLabel } from "@/components/ui/badge";
import type { ExposureBacklogItem } from "@/types/exposure-remediation";

type Dimension = {
  label: string;
  value: string;
  score?: number;
  state: "verified" | "warning" | "unavailable";
  detail: string;
};

export function exposurePriorityDimensions(item: ExposureBacklogItem): Dimension[] {
  const factors = item.priority.factors;
  return [
    {
      label: "Applicability",
      value: `${item.affectedEndpointCount} current endpoint(s)`,
      score: 100,
      state: item.affectedEndpointCount ? "verified" : "unavailable",
      detail: "Current provider assessment; hard eligibility gate.",
    },
    {
      label: "Exploit evidence",
      value: item.knownExploited
        ? "CISA KEV confirmed"
        : item.exploitAvailable
          ? "Public exploit available"
          : item.kevStatus.replaceAll("_", " "),
      score: factors.exploitEvidence,
      state:
        item.knownExploited || item.exploitAvailable
          ? "verified"
          : item.kevStatus === "unavailable" || item.kevStatus === "stale_unknown"
            ? "unavailable"
            : "warning",
      detail: "Observed provider evidence, never inferred exploitation.",
    },
    {
      label: "Likelihood",
      value:
        item.epssStatus === "available" && typeof item.epssProbability === "number"
          ? `${(item.epssProbability * 100).toFixed(1)}% EPSS`
          : item.epssStatus.replaceAll("_", " "),
      score: factors.exploitLikelihood,
      state: item.epssStatus === "available" ? "verified" : item.epssStatus === "stale" ? "warning" : "unavailable",
      detail: "Forecast signal only; not a complete risk score.",
    },
    {
      label: "Criticality",
      value: item.criticalEndpointCount
        ? `${item.criticalEndpointCount} Tier 0/1 endpoint(s)`
        : "No explicit Tier 0/1 endpoint",
      score: factors.assetCriticality,
      state: item.criticalEndpointCount ? "verified" : "warning",
      detail: "Explicit business classification only.",
    },
    {
      label: "Reachability",
      value: item.reachability.replaceAll("_", " "),
      score: factors.reachability,
      state: item.reachability === "unknown" ? "unavailable" : "verified",
      detail: "Derived from represented network telemetry.",
    },
    {
      label: "Existing controls",
      value: item.objective?.controlState ?? "unknown",
      score: factors.residualControl,
      state:
        !item.objective || item.objective.controlState === "unknown"
          ? "unavailable"
          : item.objective.controlState === "strong"
            ? "verified"
            : "warning",
      detail: "Residual exposure after recorded compensating controls.",
    },
    {
      label: "Patch availability",
      value: item.actionability.replaceAll("_", " "),
      state:
        item.actionability === "ready"
          ? "verified"
          : item.actionability === "provider_unavailable"
            ? "unavailable"
            : "warning",
      detail: `${item.patchCandidates.length} trusted candidate(s) represented.`,
    },
  ];
}

export function ExposurePriorityField({ item }: { item: ExposureBacklogItem }) {
  const dimensions = exposurePriorityDimensions(item);
  return (
    <section
      className="exposure-priority-field"
      aria-labelledby="exposure-priority-field-title"
      data-testid="explainable-priority-field"
    >
      <header>
        <div>
          <span>Explainable priority field</span>
          <h3 id="exposure-priority-field-title">
            Why {item.cveId} ranks {item.priority.score}/100
          </h3>
        </div>
        <StatusLabel tone={item.priority.score >= 85 ? "danger" : item.priority.score >= 65 ? "warning" : "info"}>
          {item.priority.score}
        </StatusLabel>
      </header>
      <div className="exposure-priority-dimensions">
        {dimensions.map((dimension) => (
          <article key={dimension.label} data-state={dimension.state}>
            {dimension.state === "verified" ? (
              <CheckCircle2 />
            ) : dimension.state === "warning" ? (
              <AlertTriangle />
            ) : (
              <CircleDashed />
            )}
            <span>
              <small>{dimension.label}</small>
              <strong>{dimension.value}</strong>
              <em>{dimension.detail}</em>
            </span>
            {typeof dimension.score === "number" ? (
              <div aria-label={`${dimension.label} factor ${dimension.score} out of 100`}>
                <i style={{ width: `${dimension.score}%` }} />
                <b>{dimension.score}</b>
              </div>
            ) : (
              <ShieldCheck />
            )}
          </article>
        ))}
      </div>
      <ForensicDepth summary="Priority calculation evidence">
        <div className="exposure-priority-reasons">
          {item.priority.reasons.map((reason) => (
            <p key={reason}>
              <CheckCircle2 />
              {reason}
            </p>
          ))}
          {item.priority.uncertainty.map((reason) => (
            <p key={reason} data-uncertain="true">
              <AlertTriangle />
              {reason}
            </p>
          ))}
          {!item.priority.reasons.length && !item.priority.uncertainty.length ? (
            <p>
              <CircleDashed />
              No explanatory reason was supplied beyond the represented factor values.
            </p>
          ) : null}
          {item.affectedAgentIds.length ? (
            <div className="exposure-affected-assets">
              <strong>Affected Agent records</strong>
              {item.affectedAgentIds.map((agentId) => (
                <Link
                  href={`/agents/${encodeURIComponent(agentId)}?origin=${encodeURIComponent("/soc/exposure")}`}
                  key={agentId}
                >
                  {agentId}
                </Link>
              ))}
            </div>
          ) : null}
        </div>
      </ForensicDepth>
    </section>
  );
}
