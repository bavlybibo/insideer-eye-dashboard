import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { operatorSupportMessageSchema } from "@/schemas/support.schema";
import { createOperatorSupportMessage } from "@/services/support.service";

export async function POST(request: Request) {
  const auth = await authorizeApi("support.message", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const parsed = await parseJsonBody(request, operatorSupportMessageSchema, { maximumBytes: 12 * 1024 });
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  try { return apiOk(await createOperatorSupportMessage(auth.scope, auth.user, parsed.data, correlationId), { scope: auth.scope, correlationId, source: "backend-core" }); }
  catch (cause) { return apiError(cause instanceof Error ? cause.message : "Support message failed.", 409, undefined, "STATE_CONFLICT", { scope: auth.scope, correlationId }); }
}
