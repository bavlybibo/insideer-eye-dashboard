import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { listRemediationProviderAudit } from "@/services/remediation";

export async function GET(request: Request) {
  const auth = await authorizeApi("remediation.manage", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok)
    return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", {
      correlationId,
    });
  const providerId = new URL(request.url).searchParams.get("providerId") ?? undefined;
  try {
    return apiOk(await listRemediationProviderAudit(auth.scope, providerId), { scope: auth.scope, correlationId });
  } catch (error) {
    return apiError(
      error instanceof Error ? error.message : "Provider audit query failed.",
      400,
      undefined,
      "VALIDATION_FAILED",
      { scope: auth.scope, correlationId },
    );
  }
}
