import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { entityGraphQuerySchema } from "@/schemas/soc.schema";
import { getSocEntityExposureGraph } from "@/services/soc/entity-graph.service";

export async function GET(request: Request) {
  const auth = await authorizeApi("soc.view", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const url = new URL(request.url);
  const parsed = entityGraphQuerySchema.safeParse(Object.fromEntries(url.searchParams.entries()));
  if (!parsed.success) return apiError("Invalid entity graph query.", 422, parsed.error.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  return apiOk(await getSocEntityExposureGraph(auth.scope, parsed.data), { scope: auth.scope, correlationId, source: "backend-core" });
}
