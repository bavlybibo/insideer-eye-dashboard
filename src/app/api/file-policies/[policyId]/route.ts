import { z } from "zod";

import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody, parseRouteParams } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { filePolicyWriteSchema } from "@/schemas/file-policy.schema";
import { updateFilePolicy } from "@/services/file-policy.service";
import type { FilePolicyWriteInput } from "@/types/file-policy";

const paramsSchema = z.object({ policyId: z.string().min(1).max(200) });

export async function PATCH(request: Request, { params }: { params: Promise<{ policyId: string }> }) {
  const auth = await authorizeApi("policies.manage", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const route = parseRouteParams(await params, paramsSchema);
  if (!route.ok) return apiError(route.message, 422, route.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  const parsed = await parseJsonBody<FilePolicyWriteInput>(request, filePolicyWriteSchema, { maximumBytes: 64_000 });
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  try {
    return apiOk(await updateFilePolicy(auth.scope, route.data.policyId, auth.user.id, parsed.data), { scope: auth.scope, correlationId, source: "backend-core" });
  } catch (error) {
    const message = error instanceof Error ? error.message : "File policy update failed.";
    return apiError(message, message.includes("changed") || message.includes("conflict") ? 409 : 422, undefined, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  }
}

