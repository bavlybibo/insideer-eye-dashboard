import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiAccepted, apiError, apiOk } from "@/lib/api/response";
import { huntingScheduleCreateSchema } from "@/schemas/soc.schema";
import {
  createHuntingSchedule,
  listHuntingSchedules,
} from "@/services/soc/scheduled-hunt.service";
import type { HuntingScheduleCreateInput } from "@/types/soc";

export async function GET(request: Request) {
  const auth = await authorizeApi("hunting.view", request);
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
    await listHuntingSchedules(auth.scope, auth.user.id),
    { scope: auth.scope, correlationId, source: "backend-core" },
  );
}

export async function POST(request: Request) {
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
  const parsed = await parseJsonBody<HuntingScheduleCreateInput>(
    request,
    huntingScheduleCreateSchema,
    { maximumBytes: 16_000 },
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
    const schedule = await createHuntingSchedule(
      auth.scope,
      auth.user.id,
      parsed.data,
      correlationId,
    );
    return apiAccepted(
      "Scheduled hunt created.",
      schedule,
      { scope: auth.scope, correlationId },
    );
  } catch (error) {
    return apiError(
      error instanceof Error ? error.message : "Scheduled hunt creation failed.",
      400,
      undefined,
      "VALIDATION_FAILED",
      { scope: auth.scope, correlationId },
    );
  }
}
