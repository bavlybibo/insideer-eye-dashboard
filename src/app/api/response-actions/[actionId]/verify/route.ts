import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody, parseRouteParams } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { RepositoryError } from "@/repositories/repository-error";
import {
  responseActionRouteParamsSchema,
  verificationRequestSchema,
} from "@/schemas/insider-risk.schema";
import { verifyResponseAction } from "@/services/insider-risk/response.service";

type VerificationBody = {
  verified: boolean;
  summary: string;
  evidenceIds: string[];
  version: number;
};

export async function POST(
  request: Request,
  { params }: { params: Promise<{ actionId: string }> },
) {
  const auth = await authorizeApi("actions.execute", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const route = parseRouteParams<{ actionId: string }>(await params, responseActionRouteParamsSchema);
  if (!route.ok) return apiError(route.message, 422, route.issues, "VALIDATION_FAILED");
  const body = await parseJsonBody<VerificationBody>(request, verificationRequestSchema);
  if (!body.ok) return apiError(body.message, 422, body.issues, "VALIDATION_FAILED");

  try {
    const action = await verifyResponseAction({
      scope: auth.scope,
      actionId: route.data.actionId,
      verified: body.data.verified,
      summary: body.data.summary,
      evidenceIds: body.data.evidenceIds,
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
      error instanceof Error ? error.message : "Verification could not be recorded.",
      conflict ? 409 : 422,
      error instanceof RepositoryError ? error.details : undefined,
      conflict ? "VERSION_CONFLICT" : "VALIDATION_FAILED",
      { scope: auth.scope, correlationId: getCorrelationId(request) },
    );
  }
}
