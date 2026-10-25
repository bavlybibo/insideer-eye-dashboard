import { getCorrelationId, parseRouteParams } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { authenticateAgent } from "@/lib/agents/auth";
import { agentApiError, agentAuthError } from "@/lib/agents/http";
import { remoteProviderWaitQuerySchema } from "@/schemas/agent-0191.schema";
import { remoteSupportSessionRouteParamsSchema } from "@/schemas/support.schema";
import { waitRemoteSupportProviderEvents } from "@/services/attended-support-provider.service";

export async function GET(request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const correlationId = getCorrelationId(request);
  const auth = await authenticateAgent(request);
  if (!auth.ok) return agentAuthError(auth, correlationId);
  const route = parseRouteParams(await params, remoteSupportSessionRouteParamsSchema);
  if (!route.ok)
    return apiError(route.message, 422, route.issues, "VALIDATION_FAILED", { scope: auth.identity, correlationId });
  const query = remoteProviderWaitQuerySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams.entries()),
  );
  if (!query.success)
    return apiError("Remote provider wait query is invalid.", 422, query.error.flatten(), "VALIDATION_FAILED", {
      scope: auth.identity,
      correlationId,
    });
  try {
    const result = await waitRemoteSupportProviderEvents(auth.identity, route.data.sessionId, query.data.cursor);
    return apiOk(result, { scope: auth.identity, correlationId, source: "backend-core" });
  } catch (cause) {
    return agentApiError(cause, { scope: auth.identity, correlationId });
  }
}
