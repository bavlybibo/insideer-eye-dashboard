import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiAccepted, apiError, apiOk } from "@/lib/api/response";
import { fleetResponseCreateSchema } from "@/schemas/soc.schema";
import { createFleetResponseCampaign, listFleetResponseCampaigns } from "@/services/soc/response.service";
import type { FleetResponseCreateInput } from "@/types/soc";

export async function GET(request: Request) {
  const auth = await authorizeApi("soc.view", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  return apiOk(await listFleetResponseCampaigns(auth.scope), { scope: auth.scope, correlationId, source: "backend-core" });
}

export async function POST(request: Request) {
  const auth = await authorizeApi("soc.response.manage", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const parsed = await parseJsonBody<FleetResponseCreateInput>(request, fleetResponseCreateSchema, { maximumBytes: 24_000 });
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  try {
    const result = await createFleetResponseCampaign({ scope: auth.scope, actor: auth.user, payload: parsed.data, correlationId });
    return apiAccepted(parsed.data.dryRun ? "Fleet response dry-run recorded; no command executed." : "Fleet response campaign created. Per-endpoint policy and approval gates remain authoritative.", result, { scope: auth.scope, correlationId });
  } catch (error) {
    return apiError(error instanceof Error ? error.message : "Fleet response campaign failed.", 409, undefined, "POLICY_CONFLICT", { scope: auth.scope, correlationId });
  }
}
