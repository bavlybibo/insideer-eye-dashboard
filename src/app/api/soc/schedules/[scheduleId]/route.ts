import { z } from "zod";

import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody, parseRouteParams } from "@/lib/api/request";
import { apiAccepted, apiError } from "@/lib/api/response";
import { huntingScheduleUpdateSchema } from "@/schemas/soc.schema";
import {
  deleteHuntingSchedule,
  updateHuntingSchedule,
} from "@/services/soc/scheduled-hunt.service";

const paramsSchema = z.object({ scheduleId: z.string().trim().min(1).max(180) }).strict();

export async function PATCH(
  request: Request,
  context: { params: Promise<{ scheduleId: string }> },
) {
  const auth = await authorizeApi("hunting.manage", request);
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
  const params = parseRouteParams(await context.params, paramsSchema);
  if (!params.ok) {
    return apiError(params.message, 422, params.issues, "VALIDATION_FAILED", {
      scope: auth.scope,
      correlationId,
    });
  }
  const parsed = await parseJsonBody(
    request,
    huntingScheduleUpdateSchema,
    { maximumBytes: 8_000 },
  );
  if (!parsed.ok) {
    return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", {
      scope: auth.scope,
      correlationId,
    });
  }
  try {
    const result = await updateHuntingSchedule(
      auth.scope,
      auth.user.id,
      params.data.scheduleId,
      parsed.data,
      correlationId,
    );
    return apiAccepted("Scheduled hunt updated.", result, {
      scope: auth.scope,
      correlationId,
    });
  } catch (error) {
    return apiError(
      error instanceof Error ? error.message : "Scheduled hunt update failed.",
      400,
      undefined,
      "VALIDATION_FAILED",
      { scope: auth.scope, correlationId },
    );
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ scheduleId: string }> },
) {
  const auth = await authorizeApi("hunting.manage", request);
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
  const params = parseRouteParams(await context.params, paramsSchema);
  if (!params.ok) {
    return apiError(params.message, 422, params.issues, "VALIDATION_FAILED", {
      scope: auth.scope,
      correlationId,
    });
  }
  try {
    const result = await deleteHuntingSchedule(
      auth.scope,
      auth.user.id,
      params.data.scheduleId,
      correlationId,
    );
    return apiAccepted("Scheduled hunt deleted.", result, {
      scope: auth.scope,
      correlationId,
    });
  } catch (error) {
    return apiError(
      error instanceof Error ? error.message : "Scheduled hunt deletion failed.",
      400,
      undefined,
      "VALIDATION_FAILED",
      { scope: auth.scope, correlationId },
    );
  }
}
