import { getCorrelationId, parseJsonBody, parseRouteParams } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { authenticateAgent } from "@/lib/agents/auth";
import { agentApiError, agentAuthError } from "@/lib/agents/http";
import { agentCommandAcknowledgementSchema, agentCommandRouteParamsSchema } from "@/schemas/agent-control-plane.schema";
import { acknowledgeAgentCommand } from "@/services/agent-control-plane.service";
import type { AgentCommandAcknowledgement } from "@/types/agent-control-plane";

export async function POST(request: Request, { params }: { params: Promise<{ commandId: string }> }) {
  const correlationId = getCorrelationId(request);
  const auth = await authenticateAgent(request);
  if (!auth.ok) return agentAuthError(auth, correlationId);
  const route = parseRouteParams<{ commandId: string }>(await params, agentCommandRouteParamsSchema);
  if (!route.ok) return apiError(route.message, 422, route.issues, "VALIDATION_FAILED", { scope: auth.identity, correlationId });
  const parsed = await parseJsonBody<AgentCommandAcknowledgement>(request, agentCommandAcknowledgementSchema);
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.identity, correlationId });
  try { return apiOk(await acknowledgeAgentCommand(auth.identity, route.data.commandId, parsed.data), { scope: auth.identity, correlationId, source: "backend-core" }); }
  catch (cause) { return agentApiError(cause, { scope: auth.identity, correlationId }); }
}
