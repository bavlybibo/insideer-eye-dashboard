import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiAccepted, apiError, apiOk } from "@/lib/api/response";
import { filePolicyWriteSchema } from "@/schemas/file-policy.schema";
import { createFilePolicy, getFilePolicyWorkspace } from "@/services/file-policy.service";
import type { FilePolicyWriteInput } from "@/types/file-policy";

export async function GET(request: Request) {
  const auth = await authorizeApi("policies.view", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  return apiOk(await getFilePolicyWorkspace(auth.scope), { scope: auth.scope, correlationId, source: "backend-core" });
}

export async function POST(request: Request) {
  const auth = await authorizeApi("policies.manage", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const parsed = await parseJsonBody<FilePolicyWriteInput>(request, filePolicyWriteSchema, { maximumBytes: 64_000 });
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  try {
    return apiAccepted("File policy created.", await createFilePolicy(auth.scope, auth.user.id, parsed.data), { scope: auth.scope, correlationId });
  } catch (error) {
    return apiError(error instanceof Error ? error.message : "File policy creation failed.", 422, undefined, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  }
}

