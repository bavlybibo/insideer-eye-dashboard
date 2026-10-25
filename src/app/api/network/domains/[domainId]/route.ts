import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseRouteParams } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { networkDomainParamsSchema } from "@/schemas/network.schema";
import { getLiveNetworkDomain } from "@/services/operational-network.service";

export async function GET(request: Request, { params }: { params: Promise<{ domainId: string }> }) {
  const auth = await authorizeApi("network.view", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const routeParams = parseRouteParams<{ domainId: string }>(await params, networkDomainParamsSchema);
  if (!routeParams.ok) return apiError(routeParams.message, 422, routeParams.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId: getCorrelationId(request) });
  const domain = await getLiveNetworkDomain(auth.scope, routeParams.data.domainId);
  return domain
    ? apiOk(domain, { source: "backend-core", scope: auth.scope, correlationId: getCorrelationId(request) })
    : apiError("Observed destination not found.", 404, undefined, "RESOURCE_NOT_FOUND", { scope: auth.scope, correlationId: getCorrelationId(request) });
}
