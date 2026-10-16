import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiAccepted, apiError, apiOk } from "@/lib/api/response";
import { detectionRuleUpdateSchema } from "@/schemas/detection-engineering.schema";
import { DetectionRuleVersionConflictError, getDetectionRuleDetail, updateDetectionRule } from "@/services/soc/detection-rule.service";
import type { DetectionRuleUpdateInput } from "@/types/detection-engineering";

export async function GET(request: Request, context: { params: Promise<{ ruleId: string }> }) {
  const auth = await authorizeApi("detections.view", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  try {
    const { ruleId } = await context.params;
    return apiOk(await getDetectionRuleDetail(auth.scope, ruleId), { scope: auth.scope, correlationId, source: "backend-core" });
  } catch (cause) {
    return apiError(cause instanceof Error ? cause.message : "Detection rule was not found.", 404, undefined, "RESOURCE_NOT_FOUND", { scope: auth.scope, correlationId });
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ ruleId: string }> }) {
  const auth = await authorizeApi("detections.manage", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const parsed = await parseJsonBody<DetectionRuleUpdateInput>(request, detectionRuleUpdateSchema, { maximumBytes: 96_000 });
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  try {
    const { ruleId } = await context.params;
    const rule = await updateDetectionRule(auth.scope, auth.user.id, ruleId, parsed.data, correlationId);
    return apiAccepted("Detection rule updated.", rule, { scope: auth.scope, correlationId });
  } catch (cause) {
    if (cause instanceof DetectionRuleVersionConflictError) {
      return apiError(cause.message, 409, { expectedVersion: cause.expectedVersion, actualVersion: cause.actualVersion }, "VERSION_CONFLICT", { scope: auth.scope, correlationId });
    }
    return apiError(cause instanceof Error ? cause.message : "Detection rule update failed.", 422, undefined, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  }
}
