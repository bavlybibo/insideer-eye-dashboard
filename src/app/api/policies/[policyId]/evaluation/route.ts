import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseRouteParams } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { policyRouteParamsSchema } from "@/schemas/policy.schema";
import { getLivePolicy } from "@/services/operational-views.service";

export async function GET(request: Request, { params }: { params: Promise<{ policyId: string }> }) {
  const auth = await authorizeApi("policies.view", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const routeParams = parseRouteParams<{ policyId: string }>(await params, policyRouteParamsSchema);
  if (!routeParams.ok) return apiError(routeParams.message, 422, routeParams.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId: getCorrelationId(request) });
  const policy = await getLivePolicy(auth.scope, routeParams.data.policyId);
  if (!policy) return apiError("Policy assignment not found.", 404, undefined, "RESOURCE_NOT_FOUND", { scope: auth.scope, correlationId: getCorrelationId(request) });
  return apiOk({
    policyId: policy.id,
    version: policy.version,
    assignedDevices: policy.assignedDevices,
    acknowledged: policy.acknowledged,
    pending: policy.pending,
    failed: policy.failed,
    compliancePercent: policy.assignedDevices ? Math.round((policy.acknowledged / policy.assignedDevices) * 100) : 0,
    lastObservedAt: policy.lastObservedAt,
    agents: policy.agents,
    truthState: "agent_acknowledgement",
  }, { source: "backend-core", scope: auth.scope, correlationId: getCorrelationId(request) });
}
