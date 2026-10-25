import { z } from "zod";

import { parseJsonBody } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import {
  authenticateGaHarness,
  recordGaDrill,
  recordGaScaleRun,
} from "@/services/soc/ga-evidence.service";

const scopeSchema = z.object({
  tenantId: z.string().min(1).max(120),
  organizationId: z.string().min(1).max(120),
  environmentId: z.string().min(1).max(120),
}).strict();

const evidenceSchema = z.record(
  z.string().max(120),
  z.union([z.string(), z.number(), z.boolean(), z.null()]),
);

const payloadSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("drill"),
    scope: scopeSchema,
    actorId: z.string().min(1).max(160).default("ga-harness"),
    drillType: z.enum([
      "console_restart",
      "agent_reconnect",
      "database_reconnect",
      "queue_backlog",
    ]),
    state: z.enum(["running", "passed", "failed", "aborted"]),
    startedAt: z.string().datetime(),
    finishedAt: z.string().datetime().optional(),
    evidence: evidenceSchema,
  }).strict(),
  z.object({
    kind: z.literal("scale"),
    scope: scopeSchema,
    actorId: z.string().min(1).max(160).default("ga-harness"),
    state: z.enum(["running", "passed", "failed", "aborted"]),
    durationSeconds: z.number().int().min(1).max(604800),
    sampleCount: z.number().int().min(0).max(1_000_000),
    failureCount: z.number().int().min(0).max(1_000_000),
    p95HealthMs: z.number().int().min(0).max(600_000),
    maxQueueDepth: z.number().int().min(0).max(10_000_000),
    startedAt: z.string().datetime(),
    finishedAt: z.string().datetime().optional(),
    evidence: evidenceSchema,
  }).strict(),
]);

type Payload = z.infer<typeof payloadSchema>;

export async function POST(request: Request) {
  if (!authenticateGaHarness(request)) {
    return apiError(
      "GA harness authentication failed.",
      401,
      undefined,
      "AUTH_REQUIRED",
    );
  }
  const parsed = await parseJsonBody<Payload>(
    request,
    payloadSchema,
    { maximumBytes: 64_000 },
  );
  if (!parsed.ok) {
    return apiError(
      parsed.message,
      422,
      parsed.issues,
      "VALIDATION_FAILED",
    );
  }
  const record = parsed.data.kind === "drill"
    ? await recordGaDrill({
        scope: parsed.data.scope,
        actorId: parsed.data.actorId,
        drillType: parsed.data.drillType,
        state: parsed.data.state,
        startedAt: parsed.data.startedAt,
        finishedAt: parsed.data.finishedAt,
        evidence: parsed.data.evidence,
      })
    : await recordGaScaleRun({
        scope: parsed.data.scope,
        actorId: parsed.data.actorId,
        state: parsed.data.state,
        durationSeconds: parsed.data.durationSeconds,
        sampleCount: parsed.data.sampleCount,
        failureCount: parsed.data.failureCount,
        p95HealthMs: parsed.data.p95HealthMs,
        maxQueueDepth: parsed.data.maxQueueDepth,
        startedAt: parsed.data.startedAt,
        finishedAt: parsed.data.finishedAt,
        evidence: parsed.data.evidence,
      });
  return apiOk(record, { source: "backend-core" });
}
