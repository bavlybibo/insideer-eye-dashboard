import { z } from "zod";

import { parseJsonBody } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { recordSchedulerHeartbeat } from "@/platform/runtime/scheduler-heartbeat";
import { authenticatePlatformScheduler } from "@/services/platform/scheduler-auth";

const payloadSchema = z.object({
  instanceId: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,119}$/u),
  releaseVersion: z.string().min(1).max(120),
  state: z.enum(["ready", "degraded"]),
  completed: z.object({
    huntsAndRules: z.number().int().min(0).max(1_000_000),
    integrations: z.number().int().min(0).max(1_000_000),
    telemetryRecovery: z.number().int().min(0).max(1_000_000),
  }).strict(),
  error: z.string().max(500).optional(),
}).strict();

type Payload = z.infer<typeof payloadSchema>;

export async function POST(request: Request) {
  if (!authenticatePlatformScheduler(request)) {
    return apiError("Platform scheduler authentication failed.", 401, undefined, "AUTH_REQUIRED");
  }
  const parsed = await parseJsonBody<Payload>(request, payloadSchema, { maximumBytes: 4_096 });
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED");
  await recordSchedulerHeartbeat(parsed.data);
  return apiOk({ accepted: true, observedAt: new Date().toISOString() }, { source: "backend-core" });
}
