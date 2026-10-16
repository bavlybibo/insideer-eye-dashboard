import { z } from "zod";

import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { updateOperationalAlert } from "@/services/operational-alert.service";

const schema = z.object({
  status: z.enum(["new","acknowledged","investigating","resolved","suppressed"]),
  ownerId: z.string().max(200).optional(),
  note: z.string().max(2000).optional(),
  suppressedUntil: z.string().datetime().optional(),
  incidentId: z.string().max(240).optional(),
});

export async function PATCH(request: Request, context: { params: Promise<{ fingerprint: string }> }) {
  const auth = await authorizeApi("incidents.manage", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const parsed = await parseJsonBody(request, schema);
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId: getCorrelationId(request) });
  const { fingerprint } = await context.params;
  const result = await updateOperationalAlert({ scope: auth.scope, fingerprint, actorId: auth.user.id, correlationId: getCorrelationId(request), ...parsed.data });
  return apiOk(result, { scope: auth.scope, correlationId: getCorrelationId(request), source: "backend-core" });
}
