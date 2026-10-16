import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiAccepted, apiError, apiOk } from "@/lib/api/response";
import { updateRingAssignSchema } from "@/schemas/soc.schema";
import {
  assignUpdateRing,
  getUpdateRingFleet,
} from "@/services/soc/update-ring.service";
import type { UpdateRingName } from "@/types/soc";

type UpdateRingInput = {
  agentIds: string[];
  desiredRing: UpdateRingName;
  targetVersion?: string;
};

export async function GET(request: Request) {
  const auth = await authorizeApi("agents.release.view", request);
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
  return apiOk(
    await getUpdateRingFleet(auth.scope),
    { scope: auth.scope, correlationId, source: "backend-core" },
  );
}

export async function POST(request: Request) {
  const auth = await authorizeApi("policies.rollout", request);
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
  const parsed = await parseJsonBody<UpdateRingInput>(
    request,
    updateRingAssignSchema,
    { maximumBytes: 32_000 },
  );
  if (!parsed.ok) {
    return apiError(
      parsed.message,
      422,
      parsed.issues,
      "VALIDATION_FAILED",
      { scope: auth.scope, correlationId },
    );
  }
  try {
    const result = await assignUpdateRing({
      scope: auth.scope,
      actorId: auth.user.id,
      agentIds: parsed.data.agentIds,
      desiredRing: parsed.data.desiredRing,
      targetVersion: parsed.data.targetVersion,
      correlationId,
    });
    return apiAccepted(
      "Desired update ring recorded.",
      result,
      { scope: auth.scope, correlationId },
    );
  } catch (error) {
    return apiError(
      error instanceof Error ? error.message : "Update ring assignment failed.",
      400,
      undefined,
      "VALIDATION_FAILED",
      { scope: auth.scope, correlationId },
    );
  }
}
