import { z } from "zod";

import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseRouteParams } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { previewFilePolicy } from "@/services/file-policy.service";

const paramsSchema = z.object({ policyId: z.string().min(1).max(200) });

export async function POST(request: Request, { params }: { params: Promise<{ policyId: string }> }) {
  const auth = await authorizeApi("policies.view", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const route = parseRouteParams(await params, paramsSchema);
  if (!route.ok) return apiError(route.message, 422, route.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  try {
    return apiOk(await previewFilePolicy(auth.scope, route.data.policyId), { scope: auth.scope, correlationId, source: "backend-core" });
  } catch (error) {
    return apiError(error instanceof Error ? error.message : "File policy preview failed.", 422, undefined, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  }
}
