import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiAccepted, apiError, apiOk } from "@/lib/api/response";
import { remediationProviderCredentialIssueSchema } from "@/schemas/remediation.schema";
import { issueRemediationProviderCredential, listRemediationProviderCredentials } from "@/services/remediation";

export async function GET(request: Request) {
  const auth = await authorizeApi("remediation.manage", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok)
    return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", {
      correlationId,
    });
  try {
    return apiOk(await listRemediationProviderCredentials(auth.scope), { scope: auth.scope, correlationId });
  } catch (error) {
    return apiError(
      error instanceof Error ? error.message : "Provider identity listing failed.",
      500,
      undefined,
      "INTERNAL_ERROR",
      { scope: auth.scope, correlationId },
    );
  }
}

export async function POST(request: Request) {
  const auth = await authorizeApi("remediation.manage", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok)
    return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", {
      correlationId,
    });
  const parsed = await parseJsonBody(request, remediationProviderCredentialIssueSchema, { maximumBytes: 16_000 });
  if (!parsed.ok)
    return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  try {
    const credential = await issueRemediationProviderCredential(auth.scope, auth.user.id, parsed.data);
    return apiAccepted(
      "Scoped provider credential issued. The plaintext credential is returned once and is never persisted.",
      credential,
      { scope: auth.scope, correlationId },
    );
  } catch (error) {
    return apiError(
      error instanceof Error ? error.message : "Provider credential issuance failed.",
      400,
      undefined,
      "VALIDATION_FAILED",
      { scope: auth.scope, correlationId },
    );
  }
}
