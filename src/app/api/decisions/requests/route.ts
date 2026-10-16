import { authorizeApi } from "@/lib/api/auth";
import { repositoryErrorResponse } from "@/lib/api/domain-error";
import { getCorrelationId, getIdempotencyKey, parseJsonBody, parseListQuery } from "@/lib/api/request";
import { apiAccepted, apiError, apiOk } from "@/lib/api/response";
import { createGovernedRequestSchema } from "@/schemas/decision.schema";
import { governedRequestService } from "@/services/governed-request.service";
import type { CreateGovernedRequestInput, GovernedRequestState } from "@/types/decision-control-plane";

export async function GET(request: Request) {
  const auth = await authorizeApi("decisions.view", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const parsedQuery = parseListQuery(request);
  if (!parsedQuery.ok) {
    return apiError(parsedQuery.message, 422, parsedQuery.issues, "VALIDATION_FAILED", {
      scope: auth.scope,
      correlationId: getCorrelationId(request),
    });
  }
  const stateFilter = parsedQuery.data.filter?.state;
  const states = (Array.isArray(stateFilter) ? stateFilter : stateFilter ? [stateFilter] : []) as GovernedRequestState[];
  const decisionFilter = parsedQuery.data.filter?.decisionId;
  const decisionId = Array.isArray(decisionFilter) ? decisionFilter[0] : decisionFilter;
  try {
    const result = await governedRequestService.list({
      tenantId: auth.scope.tenantId,
      environmentId: auth.scope.environmentId,
      decisionId,
      state: states.length ? states : undefined,
      page: parsedQuery.data.page ?? 1,
      pageSize: parsedQuery.data.pageSize ?? 25,
    });
    return apiOk(result.items, {
      scope: auth.scope,
      correlationId: getCorrelationId(request),
      pagination: { page: result.page, pageSize: result.pageSize, total: result.total },
    });
  } catch (error) {
    return repositoryErrorResponse(error, { scope: auth.scope, correlationId: getCorrelationId(request) });
  }
}

export async function POST(request: Request) {
  const auth = await authorizeApi("actions.prepare", request);
  if (!auth.ok) return apiError(auth.message, auth.status);

  const parsed = await parseJsonBody<CreateGovernedRequestInput>(request, createGovernedRequestSchema);
  if (!parsed.ok) {
    return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", {
      scope: auth.scope,
      correlationId: getCorrelationId(request),
    });
  }

  const idempotencyKey = getIdempotencyKey(request);
  if (!idempotencyKey || idempotencyKey !== parsed.data.idempotencyKey) {
    return apiError(
      "A matching Idempotency-Key is required for governed requests.",
      409,
      undefined,
      "IDEMPOTENCY_CONFLICT",
      { scope: auth.scope, correlationId: getCorrelationId(request) },
    );
  }

  try {
    const created = await governedRequestService.create(parsed.data, auth.user, auth.scope);
    return apiAccepted(
      `Request ${created.id} created. Approval, execution and verification remain separate governed states.`,
      created,
      { scope: auth.scope, correlationId: getCorrelationId(request), headers: { location: `/api/decisions/requests/${created.id}` } },
    );
  } catch (error) {
    return repositoryErrorResponse(error, { scope: auth.scope, correlationId: getCorrelationId(request) });
  }
}
