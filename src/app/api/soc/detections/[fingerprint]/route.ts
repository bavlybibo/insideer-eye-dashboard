import { z } from "zod";

import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody, parseRouteParams } from "@/lib/api/request";
import { apiAccepted, apiError } from "@/lib/api/response";
import { detectionQueueUpdateSchema } from "@/schemas/soc.schema";
import { updateSocDetection } from "@/services/soc/detection.service";

const paramsSchema = z.object({ fingerprint: z.string().min(8).max(256) });

type Context = { params: Promise<{ fingerprint: string }> };

export async function PATCH(request: Request, context: Context) {
  const auth = await authorizeApi("incidents.manage", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const route = parseRouteParams(await context.params, paramsSchema);
  if (!route.ok) return apiError(route.message, 422, route.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  const parsed = await parseJsonBody(request, detectionQueueUpdateSchema, { maximumBytes: 8_000 });
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  const record = await updateSocDetection({ ...parsed.data, scope: auth.scope, fingerprint: route.data.fingerprint, actorId: auth.user.id, correlationId });
  return apiAccepted("Detection queue state updated.", record, { scope: auth.scope, correlationId });
}
