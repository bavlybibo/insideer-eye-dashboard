import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { supportQueueQuerySchema } from "@/schemas/support.schema";
import { getSupportQueuePage } from "@/services/support-query.service";

export async function GET(request: Request) {
  const auth = await authorizeApi("support.view", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const url = new URL(request.url);
  const parsed = supportQueueQuerySchema.safeParse({
    filter: url.searchParams.get("filter") ?? undefined,
    query: url.searchParams.get("query") ?? undefined,
    cursor: url.searchParams.get("cursor") ?? undefined,
    limit: url.searchParams.get("limit") ?? undefined,
  });
  if (!parsed.success) return apiError("Support queue query is invalid.", 422, parsed.error.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  try {
    const page = await getSupportQueuePage(auth.scope, parsed.data);
    return apiOk(page, { scope: auth.scope, correlationId, source: "backend-core", pagination: { nextCursor: page.pageInfo.nextCursor, pageSize: page.pageInfo.limit } });
  } catch (cause) {
    return apiError(cause instanceof Error ? cause.message : "Support queue unavailable.", 503, undefined, "PROVIDER_UNAVAILABLE", { scope: auth.scope, correlationId });
  }
}
