import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { getLiveSituation } from "@/services/operational-views.service";

export async function GET(request: Request) {
  const auth = await authorizeApi("dashboard.view", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  return apiOk(await getLiveSituation(auth.scope), { source: "backend-core", scope: auth.scope, correlationId: getCorrelationId(request) });
}
