import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody, parseRouteParams } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { RepositoryError } from "@/repositories/repository-error";
import {
  responseActionHumanTransitionSchema,
  responseActionRouteParamsSchema,
} from "@/schemas/insider-risk.schema";
import { transitionResponseAction } from "@/services/insider-risk/response.service";

type TransitionBody = {
  state: "approved" | "rejected" | "sent" | "rolled_back";
  reason: string;
  version: number;
};

export async function POST(
  request: Request,
  { params }: { params: Promise<{ actionId: string }> },
) {
  const route = parseRouteParams<{ actionId: string }>(await params, responseActionRouteParamsSchema);
  if (!route.ok) return apiError(route.message, 422, route.issues, "VALIDATION_FAILED");
  const body = await parseJsonBody<TransitionBody>(
    request,
    responseActionHumanTransitionSchema,
  );
  if (!body.ok) return apiError(body.message, 422, body.issues, "VALIDATION_FAILED");

  const permission =
    body.data.state === "approved" || body.data.state === "rejected"
      ? "approvals.review"
      : "actions.execute";
  const auth = await authorizeApi(permission, request);
  if (!auth.ok) return apiError(auth.message, auth.status);

  try {
    const action = await transitionResponseAction({
      scope: auth.scope,
      actionId: route.data.actionId,
      state: body.data.state,
      reason: body.data.reason,
      expectedVersion: body.data.version,
      actor: auth.user,
      correlationId: getCorrelationId(request),
    });
    return apiOk(action, {
      source: "backend-core",
      scope: auth.scope,
      correlationId: getCorrelationId(request),
    });
  } catch (error) {
    const conflict = error instanceof RepositoryError && error.code === "VERSION_CONFLICT";
    return apiError(
      error instanceof Error ? error.message : "Response transition failed.",
      conflict ? 409 : 422,
      error instanceof RepositoryError ? error.details : undefined,
      conflict ? "VERSION_CONFLICT" : "VALIDATION_FAILED",
      { scope: auth.scope, correlationId: getCorrelationId(request) },
    );
  }
}
