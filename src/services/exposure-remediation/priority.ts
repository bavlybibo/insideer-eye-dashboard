import type { ExposureControlState, ExposurePriorityRecord, ExposureReachability } from "@/types/exposure-remediation";

type PriorityInput = {
  knownExploited: boolean;
  kevStatus: "confirmed" | "not_listed" | "stale_unknown" | "unavailable";
  ransomwareObserved: boolean;
  exploitAvailable: boolean;
  epssProbability?: number | null;
  epssStatus: "available" | "not_scored" | "stale" | "unavailable";
  criticality: "tier0" | "tier1" | "tier2" | "tier3" | "unclassified";
  reachability: ExposureReachability;
  controlState: ExposureControlState;
};

const criticalityFactor = { tier0: 100, tier1: 85, tier2: 60, tier3: 30, unclassified: 50 } as const;
const reachabilityFactor = { listener_observed: 85, network_observed: 65, unknown: 45 } as const;
const residualControlFactor = { none: 100, partial: 65, strong: 30, unknown: 70 } as const;

export function calculateExposurePriority(input: PriorityInput): ExposurePriorityRecord {
  const uncertainty: string[] = [];
  const reasons: string[] = [];
  const exploitEvidence = input.knownExploited ? 100 : input.exploitAvailable ? 60 : 20;
  if (input.knownExploited) reasons.push("Confirmed exploitation evidence takes precedence over forecast likelihood.");
  else if (input.exploitAvailable) reasons.push("A public exploit reference increases exploitation evidence.");
  if (input.kevStatus === "unavailable" || input.kevStatus === "stale_unknown") uncertainty.push("CISA KEV negative status is not authoritative while the signal is unavailable or stale.");

  let exploitLikelihood = 35;
  if (input.epssStatus === "available" && typeof input.epssProbability === "number") {
    exploitLikelihood = Math.round(input.epssProbability * 100);
    reasons.push(`EPSS probability contributes ${exploitLikelihood}/100 as a likelihood signal only.`);
  } else if (input.epssStatus === "stale" && typeof input.epssProbability === "number") {
    exploitLikelihood = Math.round(input.epssProbability * 100);
    uncertainty.push("EPSS value is stale and must not be treated as current probability.");
  } else {
    uncertainty.push("Current EPSS probability is unavailable or not scored; local context carries the decision.");
  }

  const factors = {
    exploitEvidence,
    exploitLikelihood,
    assetCriticality: criticalityFactor[input.criticality],
    reachability: reachabilityFactor[input.reachability],
    residualControl: residualControlFactor[input.controlState],
  };
  let score = Math.round(
    factors.exploitEvidence * 0.30
    + factors.exploitLikelihood * 0.20
    + factors.assetCriticality * 0.25
    + factors.reachability * 0.15
    + factors.residualControl * 0.10,
  );
  const kevPriorityFloorApplied = input.knownExploited && score < 85;
  const ransomwarePriorityFloorApplied = input.ransomwareObserved && score < 92;
  if (input.knownExploited) score = Math.max(score, 85);
  if (input.ransomwareObserved) { score = Math.max(score, 92); reasons.push("Ransomware campaign evidence applies the local emergency priority floor."); }
  score = Math.max(0, Math.min(100, score));

  const recommendedDueHours = input.knownExploited && ["tier0", "tier1"].includes(input.criticality)
    ? 48
    : input.knownExploited ? 72 : score >= 80 ? 72 : score >= 65 ? 168 : 720;
  return { score, factors, reasons, kevPriorityFloorApplied, ransomwarePriorityFloorApplied, uncertainty, recommendedDueHours };
}
