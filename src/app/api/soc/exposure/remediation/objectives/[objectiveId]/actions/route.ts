import { hasPermission } from "@/config/rbac";
import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiAccepted, apiError } from "@/lib/api/response";
import { exposureObjectiveActionSchema } from "@/schemas/exposure-remediation.schema";
import {
  createCampaignForExposureObjective,
  reopenExposureRemediationObjective,
  setExposureObjectiveException,
  updateExposureRemediationObjective,
  verifyExposureRemediationObjective,
} from "@/services/exposure-remediation";

export async function POST(request: Request, context: { params: Promise<{ objectiveId: string }> }) {
  const auth = await authorizeApi("remediation.manage", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const parsed = await parseJsonBody(request, exposureObjectiveActionSchema, { maximumBytes: 24_000 });
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  const { objectiveId } = await context.params;
  if (["defer", "risk_acceptance"].includes(parsed.data.action) && !hasPermission(auth.user.role, "remediation.approve")) {
    return apiError("Deferral and risk acceptance require remediation approval permission.", 403, undefined, "ACCESS_DENIED", { scope: auth.scope, correlationId });
  }
  try {
    const input = parsed.data;
    const result = input.action === "update_governance"
      ? await updateExposureRemediationObjective(auth.scope, auth.user.id, objectiveId, input)
      : input.action === "defer" || input.action === "risk_acceptance"
        ? await setExposureObjectiveException(auth.scope, auth.user.id, objectiveId, { expectedVersion: input.expectedVersion, kind: input.action, until: input.until, compensatingControl: input.compensatingControl, reason: input.reason })
        : input.action === "create_campaign"
          ? await createCampaignForExposureObjective(auth.scope, auth.user.id, objectiveId, input, correlationId)
          : input.action === "verify"
            ? await verifyExposureRemediationObjective(auth.scope, auth.user.id, objectiveId, input.expectedVersion, input.reason)
            : await reopenExposureRemediationObjective(auth.scope, auth.user.id, objectiveId, input.expectedVersion, input.reason);
    return apiAccepted(`Exposure remediation action ${input.action} accepted.`, result, { scope: auth.scope, correlationId });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Exposure remediation action failed.";
    return apiError(message, message.startsWith("VERSION_CONFLICT") ? 409 : 400, undefined, message.startsWith("VERSION_CONFLICT") ? "STATE_CONFLICT" : "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  }
}
