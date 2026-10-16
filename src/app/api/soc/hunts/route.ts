import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiAccepted, apiError, apiOk } from "@/lib/api/response";
import { savedHuntCreateSchema } from "@/schemas/soc.schema";
import { createSavedHunt, listHuntingRuns, listSavedHunts } from "@/services/agent-hunting.service";
import type { SavedHuntCreateInput } from "@/types/soc";

export async function GET(request: Request) {
  const auth = await authorizeApi("hunting.view", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const [saved, runs] = await Promise.all([listSavedHunts(auth.scope, auth.user.id), listHuntingRuns(auth.scope, 100)]);
  return apiOk({ saved, runs }, { scope: auth.scope, correlationId, source: "backend-core" });
}

export async function POST(request: Request) {
  const auth = await authorizeApi("hunting.manage", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const parsed = await parseJsonBody<SavedHuntCreateInput>(request, savedHuntCreateSchema, { maximumBytes: 32_000 });
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  return apiAccepted("Saved hunt created.", await createSavedHunt(auth.scope, auth.user.id, parsed.data, correlationId), { scope: auth.scope, correlationId });
}
