import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { getRemediationCampaignTargets } from "@/services/remediation";

export async function GET(request: Request, context: { params: Promise<{ campaignId: string }> }) {
  const auth = await authorizeApi("remediation.view", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const url = new URL(request.url);
  const limit = Number(url.searchParams.get("limit") ?? "100");
  const offset = Number(url.searchParams.get("offset") ?? "0");
  if (!Number.isInteger(limit) || !Number.isInteger(offset) || limit < 1 || limit > 200 || offset < 0) {
    return apiError("Target pagination must use limit 1-200 and a non-negative offset.", 422, undefined, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  }
  try {
    const { campaignId } = await context.params;
    return apiOk(await getRemediationCampaignTargets(auth.scope, campaignId, limit, offset), { scope: auth.scope, correlationId });
  } catch (error) {
    return apiError(error instanceof Error ? error.message : "Campaign targets could not be loaded.", 404, undefined, "RESOURCE_NOT_FOUND", { scope: auth.scope, correlationId });
  }
}
