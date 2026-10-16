import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiAccepted, apiError, apiOk } from "@/lib/api/response";
import { endpointPrivilegeRequestCreateSchema } from "@/schemas/remediation.schema";
import { createEndpointPrivilegeRequest, getEndpointPrivilegeWorkspace } from "@/services/remediation";

export async function GET(request: Request) {
  const auth = await authorizeApi("privilege.view", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  return apiOk((await getEndpointPrivilegeWorkspace(auth.scope)).requests, { scope: auth.scope, correlationId });
}

export async function POST(request: Request) {
  const auth = await authorizeApi("privilege.manage", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const parsed = await parseJsonBody(request, endpointPrivilegeRequestCreateSchema, { maximumBytes: 16_000 });
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  try {
    const elevation = await createEndpointPrivilegeRequest(auth.scope, auth.user.id, parsed.data);
    return apiAccepted("Bounded JIT elevation request recorded.", elevation, { scope: auth.scope, correlationId });
  } catch (error) {
    return apiError(error instanceof Error ? error.message : "JIT request failed.", 400, undefined, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  }
}
