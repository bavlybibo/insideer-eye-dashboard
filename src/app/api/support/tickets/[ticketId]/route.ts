import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseRouteParams } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { supportTicketDetailQuerySchema, supportTicketRouteParamsSchema } from "@/schemas/support.schema";
import { getSupportTicketDetail } from "@/services/support-query.service";

export async function GET(request: Request, { params }: { params: Promise<{ ticketId: string }> }) {
  const auth = await authorizeApi("support.view", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const route = parseRouteParams(await params, supportTicketRouteParamsSchema);
  if (!route.ok) return apiError(route.message, 422, route.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  const url = new URL(request.url);
  const query = supportTicketDetailQuerySchema.safeParse({ messageCursor: url.searchParams.get("messageCursor") ?? undefined, messageLimit: url.searchParams.get("messageLimit") ?? undefined });
  if (!query.success) return apiError("Support ticket query is invalid.", 422, query.error.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  try {
    const detail = await getSupportTicketDetail(auth.scope, route.data.ticketId, query.data);
    if (!detail) return apiError("Support request was not found.", 404, undefined, "RESOURCE_NOT_FOUND", { scope: auth.scope, correlationId });
    return apiOk(detail, { scope: auth.scope, correlationId, source: "backend-core", pagination: { nextCursor: detail.conversation.pageInfo.nextCursor, pageSize: detail.conversation.pageInfo.limit } });
  } catch (cause) {
    return apiError(cause instanceof Error ? cause.message : "Support request unavailable.", 503, undefined, "PROVIDER_UNAVAILABLE", { scope: auth.scope, correlationId });
  }
}
