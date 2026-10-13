import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiAccepted, apiError, apiOk } from "@/lib/api/response";
import { detectionRuleCreateSchema } from "@/schemas/detection-engineering.schema";
import { createDetectionRule, listDetectionRules } from "@/services/soc/detection-rule.service";
import type { DetectionRuleCreateInput } from "@/types/detection-engineering";

export async function GET(request: Request) {
  const auth = await authorizeApi("detections.view", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  return apiOk(await listDetectionRules(auth.scope), { scope: auth.scope, correlationId, source: "backend-core" });
}

export async function POST(request: Request) {
  const auth = await authorizeApi("detections.manage", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const parsed = await parseJsonBody<DetectionRuleCreateInput>(request, detectionRuleCreateSchema, { maximumBytes: 96_000 });
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  try {
    const rule = await createDetectionRule(auth.scope, auth.user.id, parsed.data, correlationId);
    return apiAccepted("Detection rule draft created.", rule, { scope: auth.scope, correlationId });
  } catch (cause) {
    return apiError(cause instanceof Error ? cause.message : "Detection rule creation failed.", 422, undefined, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  }
}
