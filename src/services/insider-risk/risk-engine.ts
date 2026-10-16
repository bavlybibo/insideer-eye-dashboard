import { createHash } from "node:crypto";

import type {
  ExplainableRiskAssessment,
  NormalizedTelemetryEvent,
  RiskFactor,
  RuleMatch,
} from "@/types/insider-risk";

function stableId(prefix: string, ...parts: string[]) {
  return `${prefix}_${createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 20)}`;
}

function sensitivityContribution(event: NormalizedTelemetryEvent) {
  if (event.file?.classification === "restricted") return 22;
  if (event.file?.classification === "confidential") return 14;
  if (event.file?.classification === "internal") return 5;
  return 0;
}

export function calculateExplainableRisk(
  event: NormalizedTelemetryEvent,
  matches: RuleMatch[],
): ExplainableRiskAssessment {
  const factors: RiskFactor[] = [];
  const deterministicContribution = Math.min(
    60,
    matches.reduce((total, match) => total + match.riskContribution, 0),
  );
  if (deterministicContribution > 0) {
    factors.push({
      id: "deterministic-rules",
      label: "Deterministic policy and detection matches",
      contribution: deterministicContribution,
      direction: "increase",
      explanation: `${matches.length} validated rule match${matches.length === 1 ? "" : "es"} contributed to the score.`,
      sourceIds: matches.map((match) => match.id),
    });
  }

  const sensitivity = sensitivityContribution(event);
  if (sensitivity > 0) {
    factors.push({
      id: "data-sensitivity",
      label: "Data sensitivity",
      contribution: sensitivity,
      direction: "increase",
      explanation: `The event references ${event.file?.classification ?? "unknown"} data classification.`,
      sourceIds: [event.eventId],
    });
  }

  if (event.destination?.approved === false || event.usb?.approved === false) {
    factors.push({
      id: "destination-trust",
      label: "Destination trust",
      contribution: 12,
      direction: "increase",
      explanation: "The destination or removable device is not approved by the current policy context.",
      sourceIds: [event.eventId],
    });
  }

  if (event.metadata.authorizedMaintenance === true || event.metadata.expectedActivity === true) {
    factors.push({
      id: "mitigating-context",
      label: "Expected operational context",
      contribution: -18,
      direction: "decrease",
      explanation: "A declared maintenance or expected-activity context reduces risk but does not remove the evidence.",
      sourceIds: [event.eventId],
    });
  }

  const dataCompleteness = Math.round(
    matches.length
      ? matches.reduce((total, match) => total + match.dataCompleteness, 0) / matches.length
      : 55,
  );
  if (dataCompleteness < 80) {
    factors.push({
      id: "missing-telemetry",
      label: "Missing telemetry",
      contribution: 6,
      direction: "increase",
      explanation: "Incomplete attribution or integrity metadata increases review priority and reduces confidence.",
      sourceIds: [event.eventId],
    });
  }

  const score = Math.max(
    0,
    Math.min(100, factors.reduce((total, factor) => total + factor.contribution, 0)),
  );
  const confidence = Math.max(35, Math.min(98, Math.round(dataCompleteness * 0.9)));

  return {
    ...event,
    id: stableId("risk", event.tenantId, event.eventId, "risk-v1"),
    subjectType: event.userId ? "user" : "device",
    subjectId: event.userId ?? event.deviceId ?? "unknown-subject",
    score,
    calculatedAt: new Date().toISOString(),
    calculationVersion: "risk-v1",
    dataCompleteness,
    confidence,
    factors,
    limitations: [
      "Risk is a review priority signal and is not proof of malicious intent.",
      ...(dataCompleteness < 80 ? ["Some required attribution or integrity telemetry is missing."] : []),
    ],
    eventIds: [event.eventId],
  };
}
