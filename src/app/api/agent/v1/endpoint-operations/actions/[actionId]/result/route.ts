import { getCorrelationId, parseJsonBody, parseRouteParams } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { authenticateAgent } from "@/lib/agents/auth";
import { agentApiError, agentAuthError } from "@/lib/agents/http";
import {
  endpointOperationsActionResultSchema,
  endpointOperationsActionRouteParamsSchema,
} from "@/schemas/agent-0191.schema";
import { recordEndpointOperationsActionResult } from "@/services/agent-0191.service";

export async function POST(request: Request, { params }: { params: Promise<{ actionId: string }> }) {
  const correlationId = getCorrelationId(request);
  const auth = await authenticateAgent(request);
  if (!auth.ok) return agentAuthError(auth, correlationId);
  const route = parseRouteParams(await params, endpointOperationsActionRouteParamsSchema);
  if (!route.ok)
    return apiError(route.message, 422, route.issues, "VALIDATION_FAILED", { scope: auth.identity, correlationId });
  const parsed = await parseJsonBody(request, endpointOperationsActionResultSchema, { maximumBytes: 16_000 });
  if (!parsed.ok)
    return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.identity, correlationId });
  try {
    return apiOk(
      await recordEndpointOperationsActionResult(auth.identity, route.data.actionId, parsed.data, correlationId),
      { scope: auth.identity, correlationId, source: "backend-core" },
    );
  } catch (cause) {
    return agentApiError(cause, { scope: auth.identity, correlationId });
  }
}
