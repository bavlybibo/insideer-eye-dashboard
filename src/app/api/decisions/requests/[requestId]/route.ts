import { authorizeApi } from "@/lib/api/auth";
import { repositoryErrorResponse } from "@/lib/api/domain-error";
import { getCorrelationId, parseJsonBody, parseRouteParams } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { governedRequestRouteParamsSchema, updateGovernedRequestSchema } from "@/schemas/decision.schema";
import { governedRequestService } from "@/services/governed-request.service";
import type { GovernedRequestState, UpdateGovernedRequestInput } from "@/types/decision-control-plane";

export async function GET(request: Request, { params }: { params: Promise<{ requestId: string }> }) {
  const auth = await authorizeApi("decisions.view", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const parsedParams = parseRouteParams<{ requestId: string }>(await params, governedRequestRouteParamsSchema);
  if (!parsedParams.ok) return apiError(parsedParams.message, 422, parsedParams.issues, "VALIDATION_FAILED");
  try {
    const governedRequest = await governedRequestService.getById(parsedParams.data.requestId, auth.scope);
    if (!governedRequest) return apiError("Governed request not found.", 404);
    return apiOk(governedRequest, { scope: auth.scope, correlationId: getCorrelationId(request) });
  } catch (error) {
    return repositoryErrorResponse(error, { scope: auth.scope, correlationId: getCorrelationId(request) });
  }
}

export async function PATCH(request: Request, { params }: { params: Promise<{ requestId: string }> }) {
  const auth = await authorizeApi("decisions.manage", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const parsedParams = parseRouteParams<{ requestId: string }>(await params, governedRequestRouteParamsSchema);
  if (!parsedParams.ok) return apiError(parsedParams.message, 422, parsedParams.issues, "VALIDATION_FAILED");
  const parsed = await parseJsonBody<{
    version: number;
    transition?: { to: GovernedRequestState; reason?: string };
  } & UpdateGovernedRequestInput>(request, updateGovernedRequestSchema);
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED");

  const { version, transition, ...changes } = parsed.data;
  try {
    const result = transition
      ? await governedRequestService.transition(
          parsedParams.data.requestId,
          transition.to,
          transition.reason,
          version,
          auth.user,
          auth.scope,
        )
      : await governedRequestService.update(
          parsedParams.data.requestId,
          changes,
          version,
          auth.user,
          auth.scope,
        );
    return apiOk(result, { scope: auth.scope, correlationId: getCorrelationId(request) });
  } catch (error) {
    return repositoryErrorResponse(error, { scope: auth.scope, correlationId: getCorrelationId(request) });
  }
}
