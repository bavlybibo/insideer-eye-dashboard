import { authenticateApi } from "@/lib/api/auth";
import { getCorrelationId } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { getLiveSearch } from "@/services/operational-views.service";

export async function GET(request: Request) {
  const auth = await authenticateApi(request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const url = new URL(request.url);
  const query = url.searchParams.get("q") ?? url.searchParams.get("search") ?? "";
  return apiOk(await getLiveSearch(auth.scope, query), {
    source: "backend-core",
    scope: auth.scope,
    correlationId: getCorrelationId(request),
  });
}
