import { z } from "zod";
import { authenticateApi, authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { getAgentControlPlaneRepository } from "@/repositories/agent-control-plane.repository.factory";
import { bindBehaviorActor } from "@/repositories/behavior-source.repository";
import { appendBehaviorReview } from "@/repositories/behavior-intelligence.repository";
import { validateExperimentalWindow } from "@/lib/behavior-intelligence/experimental-window";
import {
  executeBehaviorJob,
  getBehaviorWorkspace,
  prepareBehaviorDay,
  prepareBehaviorExperiment,
} from "@/services/behavior-intelligence.service";
const id = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[^\u0000-\u001f\u007f]+$/);
const mutation = z.discriminatedUnion("operation", [
  z.object({ operation: z.literal("prepare"), userId: id, date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).strict(),
  z
    .object({
      operation: z.literal("experiment"),
      userId: id,
      deviceId: id,
      startUtc: z.string().datetime({ offset: false }),
      endUtc: z.string().datetime({ offset: false }),
    })
    .strict()
    .superRefine((value, ctx) => {
      try {
        validateExperimentalWindow(
          { deviceId: value.deviceId, startUtc: value.startUtc, endUtc: value.endUtc },
          new Date().toISOString(),
        );
      } catch {
        ctx.addIssue({
          code: "custom",
          message:
            "A window must span 10 seconds to 4 hours within one UTC day and end no later than 4 hours from now.",
        });
      }
    }),
  z.object({ operation: z.literal("run"), analysisId: id }).strict(),
  z.object({ operation: z.literal("bind"), deviceId: id, localActor: id, userId: id, proofEventId: id }).strict(),
  z
    .object({
      operation: z.literal("review"),
      analysisId: id,
      disposition: z.enum(["needs_context", "benign_anomaly", "escalate_for_review", "insufficient_evidence"]),
      note: z.string().min(1).max(2000),
    })
    .strict(),
]);
export async function GET(request: Request) {
  const auth = await authorizeApi("risk.view", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const summaryOnly = new URL(request.url).searchParams.get("view") === "summary";
  return apiOk(await getBehaviorWorkspace(auth.scope, summaryOnly), { scope: auth.scope, correlationId: getCorrelationId(request) });
}
export async function POST(request: Request) {
  const principal = await authenticateApi(request);
  if (!principal.ok) return apiError(principal.message, principal.status);
  const body = await parseJsonBody(request, mutation, { maximumBytes: 16384 });
  if (!body.ok) return apiError(body.message, 422, body.issues, "VALIDATION_FAILED");
  const action = body.data;
  const permission =
    action.operation === "bind"
      ? "users.manage"
      : action.operation === "review"
        ? "incidents.manage"
        : "detections.manage";
  const auth = await authorizeApi(permission, request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  try {
    let result: unknown;
    if (action.operation === "prepare") result = await prepareBehaviorDay(auth.scope, action.userId, action.date);
    else if (action.operation === "experiment")
      result = await prepareBehaviorExperiment(auth.scope, action.userId, {
        deviceId: action.deviceId,
        startUtc: action.startUtc,
        endUtc: action.endUtc,
      });
    else if (action.operation === "run") result = await executeBehaviorJob(auth.scope, action.analysisId);
    else if (action.operation === "bind") {
      const device = await getAgentControlPlaneRepository().getAgentByDeviceId(auth.scope, action.deviceId);
      if (!device)
        return apiError("The endpoint is not in the authorized environment.", 404, undefined, "RESOURCE_NOT_FOUND");
      result = await bindBehaviorActor(
        auth.scope,
        action.deviceId,
        action.localActor,
        action.userId,
        auth.user.id,
        action.proofEventId,
        device.os,
      );
    } else
      result = await appendBehaviorReview(auth.scope, action.analysisId, auth.user.id, action.disposition, action.note);
    return apiOk(result, { scope: auth.scope, correlationId: getCorrelationId(request) });
  } catch (error) {
    const reason =
      error instanceof Error && /^BEHAVIOR_[A-Z_]+$/.test(error.message)
        ? error.message
        : "BEHAVIOR_OPERATION_UNAVAILABLE";
    return apiError(reason, reason.includes("DISABLED") ? 409 : 503, undefined, "STATE_CONFLICT", {
      scope: auth.scope,
      correlationId: getCorrelationId(request),
    });
  }
}
