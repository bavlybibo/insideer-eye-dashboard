import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseRouteParams } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { supportTicketRouteParamsSchema } from "@/schemas/support.schema";
import { closeOperatorSupportTicket } from "@/services/attended-support.service";

export async function POST(request: Request, { params }: { params: Promise<{ ticketId: string }> }) {
  const correlationId = getCorrelationId(request);
  const auth = await authorizeApi("support.manage", request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const route = parseRouteParams(await params, supportTicketRouteParamsSchema);
  if (!route.ok) return apiError(route.message, 422, route.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  try { return apiOk(await closeOperatorSupportTicket(auth.scope, auth.user, route.data.ticketId, correlationId), { scope: auth.scope, correlationId, source: "backend-core" }); }
  catch (cause) { return apiError(cause instanceof Error ? cause.message : "Support ticket close failed.", 409, undefined, "STATE_CONFLICT", { scope: auth.scope, correlationId }); }
}
