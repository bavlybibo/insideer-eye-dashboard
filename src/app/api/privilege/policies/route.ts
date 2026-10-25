import { hasPermission } from "@/config/rbac";
import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiAccepted, apiError, apiOk } from "@/lib/api/response";
import { endpointPrivilegePolicyCreateSchema } from "@/schemas/remediation.schema";
import { createEndpointPrivilegePolicy, getEndpointPrivilegeWorkspace } from "@/services/remediation";

export async function GET(request: Request) {
  const auth = await authorizeApi("privilege.view", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  return apiOk(await getEndpointPrivilegeWorkspace(auth.scope), { scope: auth.scope, correlationId });
}

export async function POST(request: Request) {
  const auth = await authorizeApi("privilege.manage", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const parsed = await parseJsonBody(request, endpointPrivilegePolicyCreateSchema, { maximumBytes: 24_000 });
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  if (parsed.data.approvalMode === "policy_approved" && !hasPermission(auth.user.role, "privilege.approve")) {
    return apiError("Policy-preapproved elevation requires privilege approval permission.", 403, undefined, "ACCESS_DENIED", { scope: auth.scope, correlationId });
  }
  try {
    const policy = await createEndpointPrivilegePolicy(auth.scope, auth.user.id, parsed.data);
    return apiAccepted("Endpoint privilege policy created.", policy, { scope: auth.scope, correlationId });
  } catch (error) {
    return apiError(error instanceof Error ? error.message : "Privilege policy creation failed.", 400, undefined, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  }
}
