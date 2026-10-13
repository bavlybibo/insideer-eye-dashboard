import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseRouteParams } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { networkInvestigationParamsSchema } from "@/schemas/network.schema";
import { getLiveNetworkInvestigations } from "@/services/operational-network.service";

export async function GET(request: Request, { params }: { params: Promise<{ investigationId: string }> }) {
  const auth = await authorizeApi("network.evidence.view", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const routeParams = parseRouteParams<{ investigationId: string }>(await params, networkInvestigationParamsSchema);
  if (!routeParams.ok) return apiError(routeParams.message, 422, routeParams.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId: getCorrelationId(request) });
  const data = await getLiveNetworkInvestigations(auth.scope);
  const item = data.investigations.find((investigation) => investigation.id === routeParams.data.investigationId);
  return item
    ? apiOk(item, { source: "backend-core", scope: auth.scope, correlationId: getCorrelationId(request) })
    : apiError("Network alert investigation not found.", 404, undefined, "RESOURCE_NOT_FOUND", { scope: auth.scope, correlationId: getCorrelationId(request) });
}

export async function PATCH(request: Request) {
  const auth = await authorizeApi("network.investigation.update", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  return apiError(
    "Update this investigation through the Alert Center lifecycle controls.",
    409,
    { href: "/alerts" },
    "PROVIDER_UNAVAILABLE",
    { source: "backend-core", scope: auth.scope, correlationId: getCorrelationId(request) },
  );
}
