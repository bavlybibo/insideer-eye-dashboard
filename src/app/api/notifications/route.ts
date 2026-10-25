import { authenticateApi } from "@/lib/api/auth";
import { getCorrelationId } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { getLiveNotifications } from "@/services/operational-views.service";

export async function GET(request: Request) {
  const auth = await authenticateApi(request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  return apiOk(await getLiveNotifications(auth.scope), {
    source: "backend-core",
    scope: auth.scope,
    correlationId: getCorrelationId(request),
  });
}
