import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiAccepted, apiError } from "@/lib/api/response";
import { remediationProviderCredentialRevokeSchema } from "@/schemas/remediation.schema";
import { revokeRemediationProviderCredential } from "@/services/remediation";

export async function POST(request: Request, context: { params: Promise<{ providerId: string }> }) {
  const auth = await authorizeApi("remediation.manage", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok)
    return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", {
      correlationId,
    });
  const parsed = await parseJsonBody(request, remediationProviderCredentialRevokeSchema, { maximumBytes: 16_000 });
  if (!parsed.ok)
    return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  try {
    const { providerId } = await context.params;
    const credential = await revokeRemediationProviderCredential(
      auth.scope,
      auth.user.id,
      providerId,
      parsed.data.credentialId,
      parsed.data.reason,
    );
    return apiAccepted("Provider credential revoked.", credential, { scope: auth.scope, correlationId });
  } catch (error) {
    return apiError(
      error instanceof Error ? error.message : "Provider credential revocation failed.",
      400,
      undefined,
      "VALIDATION_FAILED",
      { scope: auth.scope, correlationId },
    );
  }
}
