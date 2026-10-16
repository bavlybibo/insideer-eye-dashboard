import { handleAgentDetailGet, type AgentRouteContext } from "@/lib/agents/detail-route";

export function GET(request: Request, context: AgentRouteContext) {
  return handleAgentDetailGet(request, context, (detail) => detail.heartbeats.slice(0, 40));
}
