import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody, parseRouteParams } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { supportInternalNoteSchema, supportTicketRouteParamsSchema } from "@/schemas/support.schema";
import { addSupportInternalNote } from "@/services/support-ticket-governance.service";

export async function POST(request: Request, { params }: { params: Promise<{ ticketId: string }> }) {
  const correlationId = getCorrelationId(request);
  const auth = await authorizeApi("support.note", request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const route = parseRouteParams(await params, supportTicketRouteParamsSchema);
  if (!route.ok) return apiError(route.message, 422, route.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  const parsed = await parseJsonBody(request, supportInternalNoteSchema, { maximumBytes: 12 * 1024 });
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  try {
    return apiOk(await addSupportInternalNote(auth.scope, auth.user, route.data.ticketId, parsed.data.body, correlationId), { scope: auth.scope, correlationId, source: "backend-core" });
  } catch (cause) {
    return apiError(cause instanceof Error ? cause.message : "Internal note failed.", 409, undefined, "STATE_CONFLICT", { scope: auth.scope, correlationId });
  }
}
