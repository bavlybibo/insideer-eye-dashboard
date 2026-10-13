import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody, parseRouteParams } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import {
  incidentResponseRouteParamsSchema,
  responseActionRequestSchema,
} from "@/schemas/insider-risk.schema";
import { requestResponseAction } from "@/services/insider-risk/response.service";
import type { ResponseActionType } from "@/types/insider-risk";

type RequestBody = {
  type: ResponseActionType;
  reason: string;
  target: { type: "user" | "device" | "domain" | "process" | "file"; id: string };
  provider: string;
};

export async function POST(
  request: Request,
  { params }: { params: Promise<{ incidentId: string }> },
) {
  const auth = await authorizeApi("actions.prepare", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const route = parseRouteParams<{ incidentId: string }>(await params, incidentResponseRouteParamsSchema);
  if (!route.ok) {
    return apiError(route.message, 422, route.issues, "VALIDATION_FAILED", {
      scope: auth.scope,
      correlationId: getCorrelationId(request),
    });
  }
  const body = await parseJsonBody<RequestBody>(request, responseActionRequestSchema);
  if (!body.ok) {
    return apiError(body.message, 422, body.issues, "VALIDATION_FAILED", {
      scope: auth.scope,
      correlationId: getCorrelationId(request),
    });
  }

  try {
    const action = await requestResponseAction({
      scope: auth.scope,
      incidentId: route.data.incidentId,
      type: body.data.type,
      reason: body.data.reason,
      target: body.data.target,
      provider: body.data.provider,
      actor: auth.user,
      correlationId: getCorrelationId(request),
    });
    return apiOk(action, {
      source: "backend-core",
      scope: auth.scope,
      correlationId: getCorrelationId(request),
    });
  } catch (error) {
    return apiError(
      error instanceof Error ? error.message : "Unable to prepare response action.",
      409,
      undefined,
      "VERSION_CONFLICT",
      { scope: auth.scope, correlationId: getCorrelationId(request) },
    );
  }
}
