import { getCorrelationId, parseJsonBody, parseRouteParams } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { authenticateAgent } from "@/lib/agents/auth";
import { agentApiError, agentAuthError } from "@/lib/agents/http";
import { remoteProviderStateSchema } from "@/schemas/agent-0191.schema";
import { remoteSupportSessionRouteParamsSchema } from "@/schemas/support.schema";
import { reportRemoteSupportProviderState } from "@/services/attended-support-provider.service";

export async function POST(request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const correlationId = getCorrelationId(request);
  const auth = await authenticateAgent(request);
  if (!auth.ok) return agentAuthError(auth, correlationId);
  const route = parseRouteParams(await params, remoteSupportSessionRouteParamsSchema);
  if (!route.ok)
    return apiError(route.message, 422, route.issues, "VALIDATION_FAILED", { scope: auth.identity, correlationId });
  const parsed = await parseJsonBody(request, remoteProviderStateSchema, { maximumBytes: 64_000 });
  if (!parsed.ok)
    return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.identity, correlationId });
  try {
    return apiOk(
      await reportRemoteSupportProviderState(auth.identity, route.data.sessionId, parsed.data, correlationId),
      { scope: auth.identity, correlationId, source: "backend-core" },
    );
  } catch (cause) {
    return agentApiError(cause, { scope: auth.identity, correlationId });
  }
}
