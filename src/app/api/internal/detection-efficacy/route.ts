import { z } from "zod";

import { parseJsonBody } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import {
  authenticateDetectionEfficacyHarness,
  recordDetectionEfficacyRun,
} from "@/services/soc/detection-efficacy.service";
import type { EfficacyReportPayload } from "@/services/soc/detection-efficacy.service";
import type { AgentJsonValue } from "@/types/agent-control-plane";

const scopeSchema = z
  .object({
    tenantId: z.string().min(1).max(120),
    organizationId: z.string().min(1).max(120),
    environmentId: z.string().min(1).max(120),
  })
  .strict();

const agentJsonValueSchema: z.ZodType<AgentJsonValue> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(agentJsonValueSchema).max(256),
    z.record(z.string().max(120), agentJsonValueSchema),
  ]),
);

const reportSchema: z.ZodType<EfficacyReportPayload> = z
  .object({
    schemaVersion: z.literal("insideer-eye-detection-efficacy-v1"),
    corpusId: z.string().min(1).max(180),
    corpusVersion: z.string().min(1).max(80),
    attackFramework: z.string().min(1).max(120),
    attackFrameworkVersion: z.string().min(1).max(120),
    evidenceMode: z.enum(["synthetic_replay", "live_atomic", "mixed"]),
    verdict: z.enum(["MEASURED", "PASS", "FAIL"]),
    thresholdVerdict: z.enum(["PASS", "FAIL"]),
    summary: z
      .object({
        attackCaseRecallPercent: z.number().min(0).max(100),
        techniqueCoveragePercent: z.number().min(0).max(100),
        tacticCoveragePercent: z.number().min(0).max(100),
        benignSpecificityPercent: z.number().min(0).max(100),
        falsePositiveRatePercent: z.number().min(0).max(100),
        p50AnalyticEvaluationMs: z.number().min(0).max(600000),
        p95AnalyticEvaluationMs: z.number().min(0).max(600000),
        p99AnalyticEvaluationMs: z.number().min(0).max(600000),
        truePositiveCases: z.number().int().min(0).max(100000),
        falseNegativeCases: z.number().int().min(0).max(100000),
        falsePositiveCases: z.number().int().min(0).max(100000),
        trueNegativeCases: z.number().int().min(0).max(100000),
      })
      .catchall(agentJsonValueSchema),
    knownGaps: z.array(z.string().max(80)).max(256),
  })
  .catchall(agentJsonValueSchema);

const payloadSchema = z
  .object({
    scope: scopeSchema,
    reportSha256: z.string().regex(/^[0-9a-f]{64}$/),
    startedAt: z.string().datetime(),
    finishedAt: z.string().datetime(),
    report: reportSchema,
  })
  .strict();

type Payload = z.infer<typeof payloadSchema>;

export async function POST(request: Request) {
  if (!authenticateDetectionEfficacyHarness(request)) {
    return apiError("Detection efficacy harness authentication failed.", 401, undefined, "AUTH_REQUIRED");
  }
  const parsed = await parseJsonBody<Payload>(request, payloadSchema, { maximumBytes: 1_000_000 });
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED");
  const record = await recordDetectionEfficacyRun({
    scope: parsed.data.scope,
    report: parsed.data.report,
    reportSha256: parsed.data.reportSha256,
    startedAt: parsed.data.startedAt,
    finishedAt: parsed.data.finishedAt,
  });
  return apiOk(record, { source: "backend-core" });
}
