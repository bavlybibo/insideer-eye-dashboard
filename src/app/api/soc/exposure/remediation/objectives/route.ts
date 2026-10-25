import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiAccepted, apiError, apiOk } from "@/lib/api/response";
import { exposureObjectiveCreateSchema } from "@/schemas/exposure-remediation.schema";
import { createExposureRemediationObjective, getExposureRemediationWorkspace } from "@/services/exposure-remediation";

export async function GET(request: Request) {
  const auth = await authorizeApi("remediation.view", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  return apiOk(await getExposureRemediationWorkspace(auth.scope), { scope: auth.scope, correlationId });
}

export async function POST(request: Request) {
  const auth = await authorizeApi("remediation.manage", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const parsed = await parseJsonBody(request, exposureObjectiveCreateSchema, { maximumBytes: 24_000 });
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  try {
    return apiAccepted("Exposure remediation objective created.", await createExposureRemediationObjective(auth.scope, auth.user.id, parsed.data), { scope: auth.scope, correlationId });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Exposure objective creation failed.";
    return apiError(message, 400, undefined, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  }
}
