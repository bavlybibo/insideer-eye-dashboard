import { authorizeApi } from "@/lib/api/auth";
import { parseJsonBody } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import {
  restoreAuthorizationCreateSchema,
  restoreAuthorizationDecisionSchema,
} from "@/schemas/enterprise-security.schema";
import {
  decideRestoreAuthorization,
  listRestoreAuthorizations,
  requestRestoreAuthorization,
} from "@/services/platform/restore-authorization.service";
export async function GET(request: Request) {
  const auth = await authorizeApi("platform.restore.request", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  return apiOk(await listRestoreAuthorizations(auth.scope), { source: "backend-core", scope: auth.scope });
}
export async function POST(request: Request) {
  const auth = await authorizeApi("platform.restore.request", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const parsed = await parseJsonBody(request, restoreAuthorizationCreateSchema);
  if (!parsed.ok) return apiError("Invalid restore authorization request.", 422, parsed.issues, "VALIDATION_FAILED");
  try {
    return apiOk(await requestRestoreAuthorization(auth.scope, parsed.data, auth.user.id), {
      source: "backend-core",
      scope: auth.scope,
    });
  } catch (error) {
    return apiError(error instanceof Error ? error.message : "Restore authorization failed.", 409);
  }
}
export async function PATCH(request: Request) {
  const auth = await authorizeApi("platform.restore.approve", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const parsed = await parseJsonBody(request, restoreAuthorizationDecisionSchema);
  if (!parsed.ok) return apiError("Invalid restore authorization decision.", 422, parsed.issues, "VALIDATION_FAILED");
  try {
    return apiOk(await decideRestoreAuthorization(auth.scope, parsed.data, auth.user.id), {
      source: "backend-core",
      scope: auth.scope,
    });
  } catch (error) {
    return apiError(error instanceof Error ? error.message : "Restore authorization decision failed.", 409);
  }
}
