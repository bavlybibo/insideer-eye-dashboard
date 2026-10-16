import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseListQuery } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { getLiveNetworkInvestigations } from "@/services/operational-network.service";

export async function GET(request: Request) {
  const auth = await authorizeApi("network.view", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const query = parseListQuery(request);
  if (!query.ok) return apiError(query.message, 422, query.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId: getCorrelationId(request) });
  const data = await getLiveNetworkInvestigations(auth.scope);
  const page = query.data.page ?? 1;
  const pageSize = query.data.pageSize ?? 25;
  return apiOk(data.investigations.slice((page - 1) * pageSize, page * pageSize), {
    source: "backend-core", scope: auth.scope, correlationId: getCorrelationId(request),
    pagination: { page, pageSize, total: data.investigations.length },
  });
}

export async function POST(request: Request) {
  const auth = await authorizeApi("network.investigation.create", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  return apiError(
    "Create an incident from the live Alert Center. A separate network-investigation store is not configured.",
    409,
    { href: "/alerts", requires: "Network investigation provider" },
    "PROVIDER_UNAVAILABLE",
    { source: "backend-core", scope: auth.scope, correlationId: getCorrelationId(request) },
  );
}
