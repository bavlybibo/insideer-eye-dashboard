import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody, parseRouteParams } from "@/lib/api/request";
import { apiAccepted, apiError, apiOk } from "@/lib/api/response";
import { agentApiError } from "@/lib/agents/http";
import {
  agentCommandCreateSchema,
  agentRouteParamsSchema,
} from "@/schemas/agent-control-plane.schema";
import {
  createAgentCommand,
  listAgentCommands,
} from "@/services/agent-control-plane.service";
import type { AgentCommandCreateInput } from "@/types/agent-control-plane";

type AgentCommandsRouteContext = {
  params: Promise<{ agentId: string }>;
};

export async function GET(request: Request, { params }: AgentCommandsRouteContext) {
  const auth = await authorizeApi("agents.command.view", request);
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

  const route = parseRouteParams(await params, agentRouteParamsSchema);
  if (!route.ok) {
    return apiError(route.message, 422, route.issues, "VALIDATION_FAILED", {
      scope: auth.scope,
      correlationId,
    });
  }

  try {
    const commands = await listAgentCommands(auth.scope, route.data.agentId);
    return apiOk(commands, {
      scope: auth.scope,
      correlationId,
      source: "backend-core",
    });
  } catch (cause) {
    return agentApiError(cause, { scope: auth.scope, correlationId });
  }
}

export async function POST(request: Request, { params }: AgentCommandsRouteContext) {
  const auth = await authorizeApi("agents.command.create", request);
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

  const route = parseRouteParams(await params, agentRouteParamsSchema);
  if (!route.ok) {
    return apiError(route.message, 422, route.issues, "VALIDATION_FAILED", {
      scope: auth.scope,
      correlationId,
    });
  }

  const parsed = await parseJsonBody<AgentCommandCreateInput>(
    request,
    agentCommandCreateSchema,
  );
  if (!parsed.ok) {
    return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", {
      scope: auth.scope,
      correlationId,
    });
  }

  try {
    const command = await createAgentCommand({
      scope: auth.scope,
      actor: auth.user,
      agentId: route.data.agentId,
      command: parsed.data,
      correlationId,
    });
    const message =
      command.state === "approval_pending"
        ? "Safe command requested and awaiting approval. Nothing has executed."
        : "Safe command queued for authenticated Agent delivery. Execution is not yet verified.";

    return apiAccepted(message, command, {
      scope: auth.scope,
      correlationId,
      source: "backend-core",
    });
  } catch (cause) {
    return agentApiError(cause, { scope: auth.scope, correlationId });
  }
}
