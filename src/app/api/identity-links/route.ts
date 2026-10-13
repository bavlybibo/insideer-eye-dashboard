import { z } from "zod";

import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { setExplicitIdentityLink } from "@/services/identity-link.service";

const schema = z.object({
  endpointUserKey: z.string().min(1).max(320),
  deviceId: z.string().min(1).max(320),
  iamUserId: z.string().min(1).max(320),
}).strict();

export async function POST(request: Request) {
  const auth = await authorizeApi("users.manage", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const parsed = await parseJsonBody(request, schema);
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  try {
    const link = await setExplicitIdentityLink({ scope: auth.scope, actorId: auth.user.id, correlationId, ...parsed.data });
    return apiOk(link, { scope: auth.scope, correlationId, source: "backend-core" });
  } catch (cause) {
    return apiError(cause instanceof Error ? cause.message : "Identity link failed.", 409, undefined, "STATE_CONFLICT", { scope: auth.scope, correlationId });
  }
}
