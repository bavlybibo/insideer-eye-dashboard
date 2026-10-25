import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiAccepted, apiError } from "@/lib/api/response";
import { remediationProviderCredentialRotateSchema } from "@/schemas/remediation.schema";
import { rotateRemediationProviderCredential } from "@/services/remediation";

export async function POST(request: Request, context: { params: Promise<{ providerId: string }> }) {
  const auth = await authorizeApi("remediation.manage", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok)
    return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", {
      correlationId,
    });
  const parsed = await parseJsonBody(request, remediationProviderCredentialRotateSchema, { maximumBytes: 16_000 });
  if (!parsed.ok)
    return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  try {
    const { providerId } = await context.params;
    const credential = await rotateRemediationProviderCredential(auth.scope, auth.user.id, providerId, parsed.data);
    return apiAccepted(
      "Provider credential rotated. The replacement plaintext credential is returned once.",
      credential,
      { scope: auth.scope, correlationId },
    );
  } catch (error) {
    return apiError(
      error instanceof Error ? error.message : "Provider credential rotation failed.",
      400,
      undefined,
      "VALIDATION_FAILED",
      { scope: auth.scope, correlationId },
    );
  }
}
