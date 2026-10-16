import "server-only";

import { createHash, timingSafeEqual } from "node:crypto";

import {
  insertDetectionEfficacyRun,
  listDetectionEfficacyRunRecords,
} from "@/repositories/soc/detection-efficacy.repository";
import { createAgentControlPlaneId } from "@/services/agent-control-plane/shared";
import type { AgentJsonObject } from "@/types/agent-control-plane";
import type { DetectionEfficacyRun } from "@/types/detection-efficacy";
import type { EntityScope } from "@/types/tenancy";

function digest(value: string) {
  return createHash("sha256").update(value).digest();
}

export function authenticateDetectionEfficacyHarness(request: Request) {
  const configured = process.env.DETECTION_EFFICACY_HARNESS_TOKEN?.trim();
  if (!configured || configured.length < 24) return false;
  const header = request.headers.get("authorization") ?? "";
  const supplied = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!supplied) return false;
  return timingSafeEqual(digest(configured), digest(supplied));
}

export type EfficacyReportPayload = AgentJsonObject & {
  corpusId: string;
  corpusVersion: string;
  attackFramework: string;
  attackFrameworkVersion: string;
  evidenceMode: DetectionEfficacyRun["evidenceMode"];
  verdict: DetectionEfficacyRun["verdict"];
  thresholdVerdict: DetectionEfficacyRun["thresholdVerdict"];
  summary: AgentJsonObject;
  knownGaps: string[];
};

export async function recordDetectionEfficacyRun(input: {
  scope: EntityScope;
  report: EfficacyReportPayload;
  reportSha256: string;
  startedAt: string;
  finishedAt: string;
}) {
  const summary = input.report.summary;
  const record: DetectionEfficacyRun = {
    ...input.scope,
    id: createAgentControlPlaneId("detection_efficacy"),
    corpusId: String(input.report.corpusId),
    corpusVersion: String(input.report.corpusVersion),
    attackFramework: String(input.report.attackFramework),
    attackFrameworkVersion: String(input.report.attackFrameworkVersion),
    evidenceMode: input.report.evidenceMode,
    verdict: input.report.verdict,
    thresholdVerdict: input.report.thresholdVerdict,
    attackCaseRecallPercent: Number(summary.attackCaseRecallPercent ?? 0),
    techniqueCoveragePercent: Number(summary.techniqueCoveragePercent ?? 0),
    tacticCoveragePercent: Number(summary.tacticCoveragePercent ?? 0),
    benignSpecificityPercent: Number(summary.benignSpecificityPercent ?? 0),
    falsePositiveRatePercent: Number(summary.falsePositiveRatePercent ?? 0),
    p50AnalyticEvaluationMs: Number(summary.p50AnalyticEvaluationMs ?? 0),
    p95AnalyticEvaluationMs: Number(summary.p95AnalyticEvaluationMs ?? 0),
    p99AnalyticEvaluationMs: Number(summary.p99AnalyticEvaluationMs ?? 0),
    truePositiveCases: Number(summary.truePositiveCases ?? 0),
    falseNegativeCases: Number(summary.falseNegativeCases ?? 0),
    falsePositiveCases: Number(summary.falsePositiveCases ?? 0),
    trueNegativeCases: Number(summary.trueNegativeCases ?? 0),
    knownGaps: input.report.knownGaps.slice(0, 256),
    reportSha256: input.reportSha256,
    startedAt: input.startedAt,
    finishedAt: input.finishedAt,
    report: input.report,
  };
  await insertDetectionEfficacyRun(input.scope, record);
  return record;
}

export async function listDetectionEfficacyRuns(scope: EntityScope, limit = 20) {
  return listDetectionEfficacyRunRecords(scope, limit);
}
