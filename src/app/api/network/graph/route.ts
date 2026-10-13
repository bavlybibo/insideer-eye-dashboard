import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseListQuery } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { getLiveNetworkGraph } from "@/services/operational-network.service";

export async function GET(request: Request) {
  const auth = await authorizeApi("network.view", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const query = parseListQuery(request);
  if (!query.ok) return apiError(query.message, 422, query.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId: getCorrelationId(request) });
  const graph = await getLiveNetworkGraph(auth.scope);
  return apiOk(graph, { source: "backend-core", scope: auth.scope, correlationId: getCorrelationId(request), pagination: { cursor: query.data.cursor, nextCursor: graph.nextCursor } });
}
