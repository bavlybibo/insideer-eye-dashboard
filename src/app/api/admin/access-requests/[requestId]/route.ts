import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody, parseRouteParams } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import {
  registrationRequestActionSchema,
  registrationRequestRouteParamsSchema,
} from "@/schemas/auth.schema";
import { updateRegistrationRequest } from "@/services/registration-request.service";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ requestId: string }> },
) {
  const correlationId = getCorrelationId(request);
  const auth = await authorizeApi("users.manage", request);
  if (!auth.ok) {
    return apiError(
      auth.message,
      auth.status,
      undefined,
      auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED",
      { correlationId },
    );
  }

  const route = parseRouteParams(await params, registrationRequestRouteParamsSchema);
  if (!route.ok) {
    return apiError(route.message, 422, route.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  }
  const parsed = await parseJsonBody(request, registrationRequestActionSchema, { maximumBytes: 4 * 1024 });
  if (!parsed.ok) {
    return apiError("Enter a valid access-request action.", 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  }

  try {
    const updated = await updateRegistrationRequest(
      auth.user,
      auth.scope,
      route.data.requestId,
      parsed.data.action,
      parsed.data.notes,
      correlationId,
    );
    if (!updated) return apiError("Access request was not found.", 404, undefined, "RESOURCE_NOT_FOUND", { scope: auth.scope, correlationId });
    return apiOk(updated, { scope: auth.scope, correlationId, source: "backend-core" });
  } catch (error) {
    console.error("Access-request update failed", error instanceof Error ? error.message : "unknown");
    return apiError("The access request could not be updated.", 500, undefined, "UNKNOWN_ERROR", { scope: auth.scope, correlationId });
  }
}
