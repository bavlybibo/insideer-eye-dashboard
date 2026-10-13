import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseRouteParams, readJsonBody } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { policyRouteParamsSchema } from "@/schemas/policy.schema";
import { getLivePolicy } from "@/services/operational-views.service";
import { updateLiveAgentPolicy } from "@/services/agent-policy-authoring.service";
import type { EditableAgentPolicy } from "@/types/agent-policy-authoring";

export async function GET(request: Request, { params }: { params: Promise<{ policyId: string }> }) {
  const auth = await authorizeApi("policies.view", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const routeParams = parseRouteParams<{ policyId: string }>(await params, policyRouteParamsSchema);
  if (!routeParams.ok) return apiError(routeParams.message, 422, routeParams.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId: getCorrelationId(request) });
  const policy = await getLivePolicy(auth.scope, routeParams.data.policyId);
  return policy
    ? apiOk(policy, { source: "backend-core", scope: auth.scope, correlationId: getCorrelationId(request) })
    : apiError("Policy assignment not found.", 404, undefined, "RESOURCE_NOT_FOUND", { scope: auth.scope, correlationId: getCorrelationId(request) });
}

export async function PUT(request: Request, { params }: { params: Promise<{ policyId: string }> }) {
  const auth = await authorizeApi("policies.manage", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const correlationId = getCorrelationId(request);
  const routeParams = parseRouteParams<{ policyId: string }>(await params, policyRouteParamsSchema);
  if (!routeParams.ok) return apiError(routeParams.message, 422, routeParams.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });

  const body = await readJsonBody(request, 256 * 1024);
  if (!body.ok) return apiError(body.message, 422, undefined, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  const controls = body.data as EditableAgentPolicy;

  try {
    const result = await updateLiveAgentPolicy({
      scope: auth.scope,
      policyId: routeParams.data.policyId,
      actor: auth.user,
      correlationId,
      controls,
    });
    return apiOk(result, { source: "backend-core", scope: auth.scope, correlationId });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Policy update failed.";
    return apiError(message, 422, undefined, "VALIDATION_FAILED", { source: "backend-core", scope: auth.scope, correlationId });
  }
}
