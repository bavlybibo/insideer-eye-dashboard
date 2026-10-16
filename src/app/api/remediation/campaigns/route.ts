import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiAccepted, apiError, apiOk } from "@/lib/api/response";
import { remediationCampaignCreateSchema } from "@/schemas/remediation.schema";
import { createRemediationCampaign, getRemediationCampaigns } from "@/services/remediation";

export async function GET(request: Request) {
  const auth = await authorizeApi("remediation.view", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  return apiOk(await getRemediationCampaigns(auth.scope), { scope: auth.scope, correlationId });
}

export async function POST(request: Request) {
  const auth = await authorizeApi("remediation.manage", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const parsed = await parseJsonBody(request, remediationCampaignCreateSchema, { maximumBytes: 48_000 });
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  try {
    const campaign = await createRemediationCampaign(auth.scope, auth.user.id, parsed.data, correlationId);
    return apiAccepted("Draft remediation campaign created.", campaign, { scope: auth.scope, correlationId });
  } catch (error) {
    return apiError(error instanceof Error ? error.message : "Campaign creation failed.", 400, undefined, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  }
}
