import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseListQuery } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { getLiveNetwork } from "@/services/operational-views.service";

export async function GET(request: Request) {
  const auth = await authorizeApi("network.view", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const query = parseListQuery(request);
  if (!query.ok) return apiError(query.message, 422, query.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId: getCorrelationId(request) });
  const network = await getLiveNetwork(auth.scope);
  const page = query.data.page ?? 1;
  const pageSize = query.data.pageSize ?? 25;
  return apiOk(network.paths.slice((page - 1) * pageSize, page * pageSize), {
    source: "backend-core", scope: auth.scope, correlationId: getCorrelationId(request),
    pagination: { page, pageSize, total: network.paths.length },
  });
}
