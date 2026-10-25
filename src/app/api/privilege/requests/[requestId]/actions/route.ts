import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiAccepted, apiError } from "@/lib/api/response";
import { endpointPrivilegeRequestActionSchema } from "@/schemas/remediation.schema";
import { actOnEndpointPrivilegeRequest } from "@/services/remediation";

export async function POST(request: Request, context: { params: Promise<{ requestId: string }> }) {
  const auth = await authorizeApi("privilege.approve", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const parsed = await parseJsonBody(request, endpointPrivilegeRequestActionSchema, { maximumBytes: 12_000 });
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  try {
    const { requestId } = await context.params;
    const result = await actOnEndpointPrivilegeRequest(auth.scope, auth.user.id, requestId, parsed.data.action, parsed.data.reason);
    return apiAccepted(`JIT request ${parsed.data.action} accepted.`, result, { scope: auth.scope, correlationId });
  } catch (error) {
    return apiError(error instanceof Error ? error.message : "JIT request action failed.", 400, undefined, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  }
}
