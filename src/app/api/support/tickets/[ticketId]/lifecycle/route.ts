import { hasPermission } from "@/config/rbac";
import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody, parseRouteParams } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { supportLifecycleSchema, supportTicketRouteParamsSchema } from "@/schemas/support.schema";
import { transitionSupportTicket } from "@/services/support-ticket-governance.service";

export async function POST(request: Request, { params }: { params: Promise<{ ticketId: string }> }) {
  const correlationId = getCorrelationId(request);
  const auth = await authorizeApi("support.view", request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const route = parseRouteParams(await params, supportTicketRouteParamsSchema);
  if (!route.ok) return apiError(route.message, 422, route.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  const parsed = await parseJsonBody(request, supportLifecycleSchema, { maximumBytes: 8 * 1024 });
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  const permission = parsed.data.action === "escalate" ? "support.escalate" as const : "support.resolve" as const;
  if (!hasPermission(auth.user.role, permission)) return apiError("This support lifecycle action is not permitted for your role.", 403, undefined, "ACCESS_DENIED", { scope: auth.scope, correlationId });
  try {
    return apiOk(await transitionSupportTicket(auth.scope, auth.user, route.data.ticketId, parsed.data, correlationId), { scope: auth.scope, correlationId, source: "backend-core" });
  } catch (cause) {
    return apiError(cause instanceof Error ? cause.message : "Support lifecycle action failed.", 409, undefined, "STATE_CONFLICT", { scope: auth.scope, correlationId });
  }
}
