import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { getSocOverview } from "@/services/soc/overview.service";

export async function GET(request: Request) {
  const auth = await authorizeApi("soc.view", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  return apiOk(await getSocOverview(auth.scope, auth.user.id), { scope: auth.scope, correlationId, source: "backend-core" });
}
