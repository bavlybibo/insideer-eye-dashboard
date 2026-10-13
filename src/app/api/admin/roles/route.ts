import { authorizeApi } from "@/lib/api/auth";
import { ROLE_LABELS, ROLE_PERMISSIONS } from "@/config/rbac";
import { getCorrelationId } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
export async function GET(request: Request) { const auth = await authorizeApi("organization.view", request); if (!auth.ok) return apiError(auth.message, auth.status); const roles = Object.entries(ROLE_LABELS).map(([id, label]) => ({ id, label, permissions: ROLE_PERMISSIONS[id as keyof typeof ROLE_PERMISSIONS] })); return apiOk(roles, { source: "backend-core", scope: auth.scope, correlationId: getCorrelationId(request) }); }
