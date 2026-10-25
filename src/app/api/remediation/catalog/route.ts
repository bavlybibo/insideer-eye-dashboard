import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiAccepted, apiError, apiOk } from "@/lib/api/response";
import { patchCatalogImportSchema } from "@/schemas/remediation.schema";
import { getPatchCatalog, importPatchCatalogItem } from "@/services/remediation";

export async function GET(request: Request) {
  const auth = await authorizeApi("remediation.view", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  return apiOk(await getPatchCatalog(auth.scope), { scope: auth.scope, correlationId });
}

export async function POST(request: Request) {
  const auth = await authorizeApi("remediation.manage", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const parsed = await parseJsonBody(request, patchCatalogImportSchema, { maximumBytes: 64_000 });
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  try {
    const item = await importPatchCatalogItem(auth.scope, auth.user.id, parsed.data);
    return apiAccepted("Trusted patch catalog metadata recorded.", item, { scope: auth.scope, correlationId });
  } catch (error) {
    return apiError(error instanceof Error ? error.message : "Patch catalog import failed.", 400, undefined, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  }
}
