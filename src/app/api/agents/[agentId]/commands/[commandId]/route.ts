import { z } from "zod";

import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody, parseRouteParams } from "@/lib/api/request";
import { apiAccepted, apiError, apiOk } from "@/lib/api/response";
import { agentApiError } from "@/lib/agents/http";
import { agentCommandRouteParamsSchema } from "@/schemas/agent-control-plane.schema";
import {
  approveAgentCommand,
  cancelAgentCommand,
  getAgentCommand,
} from "@/services/agent-control-plane.service";

const actionSchema = z
  .object({
    action: z.enum(["approve", "cancel"]),
    reason: z
      .string()
      .trim()
      .min(8)
      .max(2000)
      .default("Governed Agent command review."),
    version: z.number().int().positive().optional(),
  })
  .strict();

type CommandRouteContext = {
  params: Promise<{ agentId: string; commandId: string }>;
};

export async function GET(request: Request, { params }: CommandRouteContext) {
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

  const route = parseRouteParams(await params, agentCommandRouteParamsSchema);
  if (!route.ok) {
    return apiError(route.message, 422, route.issues, "VALIDATION_FAILED", {
      scope: auth.scope,
      correlationId,
    });
  }

  try {
    const value = await getAgentCommand(auth.scope, route.data.commandId);
    if (!value || value.command.agentId !== route.data.agentId) {
      return apiError("Command not found.", 404, undefined, "COMMAND_NOT_FOUND", {
        scope: auth.scope,
        correlationId,
      });
    }

    return apiOk(value, {
      scope: auth.scope,
      correlationId,
      source: "backend-core",
    });
  } catch (cause) {
    return agentApiError(cause, { scope: auth.scope, correlationId });
  }
}

export async function POST(request: Request, { params }: CommandRouteContext) {
  const correlationId = getCorrelationId(request);
  const parsedRoute = parseRouteParams(await params, agentCommandRouteParamsSchema);
  if (!parsedRoute.ok) {
    return apiError(parsedRoute.message, 422, parsedRoute.issues, "VALIDATION_FAILED", {
      correlationId,
    });
  }

  const parsed = await parseJsonBody(request, actionSchema);
  if (!parsed.ok) {
    return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", {
      correlationId,
    });
  }

  const permission =
    parsed.data.action === "approve" ? "agents.manage" : "agents.command.cancel";
  const auth = await authorizeApi(permission, request);
  if (!auth.ok) {
    return apiError(
      auth.message,
      auth.status,
      undefined,
      auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED",
      { correlationId },
    );
  }

  try {
    const command =
      parsed.data.action === "approve"
        ? await approveAgentCommand({
            scope: auth.scope,
            commandId: parsedRoute.data.commandId,
            actorId: auth.user.id,
            correlationId,
          })
        : await cancelAgentCommand({
            scope: auth.scope,
            commandId: parsedRoute.data.commandId,
            actorId: auth.user.id,
            reason: parsed.data.reason,
            correlationId,
          });

    if (command.agentId !== parsedRoute.data.agentId) {
      return apiError(
        "Command does not belong to this Agent.",
        403,
        undefined,
        "SCOPE_MISMATCH",
        { scope: auth.scope, correlationId },
      );
    }

    return apiAccepted(
      parsed.data.action === "approve"
        ? "Command approved and queued. It has not executed yet."
        : "Command cancelled before completion.",
      command,
      { scope: auth.scope, correlationId, source: "backend-core" },
    );
  } catch (cause) {
    return agentApiError(cause, { scope: auth.scope, correlationId });
  }
}
