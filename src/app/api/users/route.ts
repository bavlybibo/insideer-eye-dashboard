import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseListQuery } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { getUserManagementData } from "@/services/user.service";

export async function GET(request: Request) {
  const auth = await authorizeApi("users.view", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const query = parseListQuery(request);
  if (!query.ok) {
    return apiError(query.message, 422, query.issues, "VALIDATION_FAILED", {
      scope: auth.scope,
      correlationId: getCorrelationId(request),
    });
  }
  const data = await getUserManagementData(auth.scope);
  return apiOk(data, {
    scope: auth.scope,
    correlationId: getCorrelationId(request),
    pagination: { page: query.data.page ?? 1, pageSize: query.data.pageSize ?? 25, total: data.users.length },
  });
}
