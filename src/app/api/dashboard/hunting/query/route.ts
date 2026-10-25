import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { huntingQuerySchema } from "@/schemas/agent-exposure.schema";
import { runHuntingQuery } from "@/services/agent-hunting.service";
import type { HuntingQueryInput } from "@/types/agent-control-plane";

export async function POST(request: Request) {
  const auth = await authorizeApi("hunting.view", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const parsed = await parseJsonBody<HuntingQueryInput>(request, huntingQuerySchema, { maximumBytes: 64_000 });
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  try {
    return apiOk(await runHuntingQuery(auth.scope, parsed.data, auth.user.id, correlationId), { scope: auth.scope, correlationId, source: "backend-core" });
  } catch (cause) {
    return apiError(cause instanceof Error ? cause.message : "Hunting query failed.", 422, undefined, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  }
}
