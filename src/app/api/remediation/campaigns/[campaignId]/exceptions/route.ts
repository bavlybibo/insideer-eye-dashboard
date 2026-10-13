import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiAccepted, apiError } from "@/lib/api/response";
import { remediationExceptionCreateSchema } from "@/schemas/remediation.schema";
import { createRemediationException } from "@/services/remediation";

export async function POST(request: Request, context: { params: Promise<{ campaignId: string }> }) {
  const auth = await authorizeApi("remediation.manage", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const parsed = await parseJsonBody(request, remediationExceptionCreateSchema, { maximumBytes: 24_000 });
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  try {
    const { campaignId } = await context.params;
    const exception = await createRemediationException(auth.scope, auth.user.id, campaignId, parsed.data);
    return apiAccepted("Remediation exception documented.", exception, { scope: auth.scope, correlationId });
  } catch (error) {
    return apiError(error instanceof Error ? error.message : "Exception creation failed.", 400, undefined, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  }
}
