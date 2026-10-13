import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiAccepted, apiError, apiOk } from "@/lib/api/response";
import { entityCriticalityUpsertSchema } from "@/schemas/soc.schema";
import { listSocEntityCriticality, upsertSocEntityCriticality } from "@/services/soc/entity-graph.service";

export async function GET(request: Request) {
  const auth = await authorizeApi("soc.view", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  return apiOk(await listSocEntityCriticality(auth.scope), { scope: auth.scope, correlationId, source: "backend-core" });
}

export async function PUT(request: Request) {
  const auth = await authorizeApi("exposure.criticality.manage", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const parsed = await parseJsonBody(request, entityCriticalityUpsertSchema, { maximumBytes: 3_000 });
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  const record = await upsertSocEntityCriticality(auth.scope, auth.user.id, parsed.data, correlationId);
  return apiAccepted("Entity criticality updated.", record, { scope: auth.scope, correlationId });
}
