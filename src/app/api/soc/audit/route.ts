import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { getSocAuditCenter } from "@/services/soc/audit.service";

export async function GET(request: Request) {
  const auth = await authorizeApi("audit.view", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const url = new URL(request.url);
  const data = await getSocAuditCenter(auth.scope, {
    eventType: url.searchParams.get("eventType") ?? undefined,
    outcome: url.searchParams.get("outcome") ?? undefined,
    actorId: url.searchParams.get("actorId") ?? undefined,
    targetId: url.searchParams.get("targetId") ?? undefined,
    search: url.searchParams.get("search") ?? undefined,
    limit: Number(url.searchParams.get("limit") ?? "250"),
  });
  return apiOk(data, { scope: auth.scope, correlationId, source: "backend-core" });
}
