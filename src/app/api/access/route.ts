import { authorizeApi } from "@/lib/api/auth";
import { ROLE_LABELS, ROLE_PERMISSIONS } from "@/config/rbac";
import { getCorrelationId } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";

export async function GET(request: Request) {
  const auth = await authorizeApi("access.view", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  return apiOk({
    userId: auth.user.id,
    role: auth.user.role,
    roleLabel: ROLE_LABELS[auth.user.role],
    permissions: ROLE_PERMISSIONS[auth.user.role],
    scope: auth.scope,
    externalDirectoryConnected: false,
    mutationSupported: false,
    truthState: "backend_authorization",
  }, { source: "backend-core", scope: auth.scope, correlationId: getCorrelationId(request) });
}
