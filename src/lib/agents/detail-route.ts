import type { ApiResponseOptions } from "@/lib/api/response";
import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseRouteParams } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { agentApiError } from "@/lib/agents/http";
import { agentRouteParamsSchema } from "@/schemas/agent-control-plane.schema";
import { getAgentDetail } from "@/services/agent-control-plane.service";
import type { AgentDetail } from "@/types/agent-control-plane";

export type AgentRouteContext = {
  params: Promise<{ agentId: string }>;
};

type AgentDetailSelector<T> = (detail: AgentDetail) => T;
type AgentResponseOptions = (detail: AgentDetail) => Pick<ApiResponseOptions, "headers">;

export async function handleAgentDetailGet<T>(
  request: Request,
  context: AgentRouteContext,
  select: AgentDetailSelector<T>,
  responseOptions?: AgentResponseOptions,
) {
  const auth = await authorizeApi("agents.view", request);
  const correlationId = getCorrelationId(request);

  if (!auth.ok) {
    return apiError(
      auth.message,
      auth.status,
      undefined,
      auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED",
      { correlationId },
    );
  }

  const route = parseRouteParams(await context.params, agentRouteParamsSchema);
  if (!route.ok) {
    return apiError(route.message, 422, route.issues, "VALIDATION_FAILED", {
      scope: auth.scope,
      correlationId,
    });
  }

  try {
    const { agentId } = route.data as { agentId: string };
    const detail = await getAgentDetail(auth.scope, agentId);
    if (!detail) {
      return apiError("Agent not found.", 404, undefined, "AGENT_NOT_FOUND", {
        scope: auth.scope,
        correlationId,
      });
    }

    return apiOk(select(detail), {
      scope: auth.scope,
      correlationId,
      source: "backend-core",
      ...responseOptions?.(detail),
    });
  } catch (cause) {
    return agentApiError(cause, { scope: auth.scope, correlationId });
  }
}
