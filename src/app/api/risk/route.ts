import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { getRiskCenterData } from "@/services/risk.service";

export async function GET(request: Request) {
  const auth = await authorizeApi("risk.view", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  return apiOk(await getRiskCenterData(auth.scope), {
    scope: auth.scope,
    correlationId: getCorrelationId(request),
  });
}
