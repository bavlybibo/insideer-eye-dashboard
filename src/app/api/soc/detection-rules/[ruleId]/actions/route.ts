import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiAccepted, apiError } from "@/lib/api/response";
import { detectionRuleActionSchema } from "@/schemas/detection-engineering.schema";
import { transitionDetectionRule } from "@/services/soc/detection-rule.service";
import type { DetectionRuleAction } from "@/types/detection-engineering";

type ActionInput = { action: DetectionRuleAction; windowHours?: number };

export async function POST(request: Request, context: { params: Promise<{ ruleId: string }> }) {
  const auth = await authorizeApi("detections.manage", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const parsed = await parseJsonBody<ActionInput>(request, detectionRuleActionSchema, { maximumBytes: 16_000 });
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  try {
    const { ruleId } = await context.params;
    const result = await transitionDetectionRule(auth.scope, auth.user.id, ruleId, parsed.data.action, correlationId, parsed.data.windowHours);
    return apiAccepted(`Detection rule ${parsed.data.action} accepted.`, result, { scope: auth.scope, correlationId });
  } catch (cause) {
    return apiError(cause instanceof Error ? cause.message : "Detection rule action failed.", 422, undefined, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  }
}
