import { hasPermission } from "@/config/rbac";
import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiAccepted, apiError } from "@/lib/api/response";
import { remediationCampaignActionSchema } from "@/schemas/remediation.schema";
import {
  approveRemediationCampaign,
  cancelRemediationCampaign,
  planRemediationCampaign,
  queueRemediationRollback,
  retryFailedRemediationTargets,
  setRemediationCampaignPaused,
  startNextRemediationWave,
  verifyRemediationCampaign,
} from "@/services/remediation";

export async function POST(request: Request, context: { params: Promise<{ campaignId: string }> }) {
  const auth = await authorizeApi("remediation.manage", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const parsed = await parseJsonBody(request, remediationCampaignActionSchema, { maximumBytes: 16_000 });
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  const { campaignId } = await context.params;
  const { action, expectedVersion, reason } = parsed.data;
  if (["approve", "rollback"].includes(action) && !hasPermission(auth.user.role, "remediation.approve")) {
    return apiError("This action requires remediation approval permission.", 403, undefined, "ACCESS_DENIED", { scope: auth.scope, correlationId });
  }
  try {
    const result = action === "plan"
      ? await planRemediationCampaign(auth.scope, auth.user.id, campaignId, expectedVersion, reason)
      : action === "approve"
        ? await approveRemediationCampaign(auth.scope, auth.user.id, campaignId, expectedVersion, reason, correlationId)
        : action === "start_next_wave"
          ? await startNextRemediationWave(auth.scope, auth.user.id, campaignId, expectedVersion, reason)
          : action === "pause"
            ? await setRemediationCampaignPaused(auth.scope, auth.user.id, campaignId, expectedVersion, true, reason)
            : action === "resume"
              ? await setRemediationCampaignPaused(auth.scope, auth.user.id, campaignId, expectedVersion, false, reason)
              : action === "verify"
                ? await verifyRemediationCampaign(auth.scope, auth.user.id, campaignId, expectedVersion, reason)
                : action === "retry_failed"
                  ? await retryFailedRemediationTargets(auth.scope, auth.user.id, campaignId, expectedVersion, reason)
                  : action === "rollback"
                    ? await queueRemediationRollback(auth.scope, auth.user.id, campaignId, expectedVersion, reason)
                    : await cancelRemediationCampaign(auth.scope, auth.user.id, campaignId, expectedVersion, reason);
    return apiAccepted(`Campaign action ${action} accepted.`, result, { scope: auth.scope, correlationId });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Campaign action failed.";
    return apiError(message, message.startsWith("VERSION_CONFLICT") ? 409 : 400, undefined, message.startsWith("VERSION_CONFLICT") ? "STATE_CONFLICT" : "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  }
}
