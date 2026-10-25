import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { getHuntingSchema } from "@/services/agent-hunting.service";

export async function GET(request: Request) {
  const auth = await authorizeApi("hunting.view", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  return apiOk(getHuntingSchema(), { scope: auth.scope, correlationId, source: "backend-core" });
}
