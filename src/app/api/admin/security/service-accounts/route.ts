import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { createServiceAccountSchema, serviceAccountActionSchema } from "@/schemas/enterprise-security.schema";
import {
  createServiceAccount,
  listServiceAccounts,
  rotateServiceAccountCredential,
  setServiceAccountState,
} from "@/services/platform/service-account.service";

export async function GET(request: Request) {
  const auth = await authorizeApi("service_accounts.manage", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  return apiOk(await listServiceAccounts(auth.scope), {
    source: "backend-core",
    scope: auth.scope,
    correlationId: getCorrelationId(request),
  });
}

export async function POST(request: Request) {
  const auth = await authorizeApi("service_accounts.manage", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const parsed = await parseJsonBody(request, createServiceAccountSchema);
  if (!parsed.ok) return apiError("Invalid service-account request.", 422, parsed.issues, "VALIDATION_FAILED");
  try {
    return apiOk(await createServiceAccount(auth.scope, parsed.data, auth.user.id, request), {
      source: "backend-core",
      scope: auth.scope,
      correlationId: getCorrelationId(request),
    });
  } catch (error) {
    return apiError(error instanceof Error ? error.message : "Service-account creation failed.", 409);
  }
}

export async function PATCH(request: Request) {
  const auth = await authorizeApi("service_accounts.manage", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const parsed = await parseJsonBody(request, serviceAccountActionSchema);
  if (!parsed.ok) return apiError("Invalid service-account action.", 422, parsed.issues, "VALIDATION_FAILED");
  try {
    if (parsed.data.action === "rotate")
      return apiOk(
        await rotateServiceAccountCredential(
          auth.scope,
          parsed.data.serviceAccountId,
          parsed.data.ttlDays,
          auth.user.id,
          request,
        ),
        { source: "backend-core", scope: auth.scope },
      );
    await setServiceAccountState(
      auth.scope,
      parsed.data.serviceAccountId,
      parsed.data.action === "enable" ? "active" : "disabled",
      auth.user.id,
      parsed.data.reason,
    );
    return apiOk(
      { state: parsed.data.action === "enable" ? "active" : "disabled" },
      { source: "backend-core", scope: auth.scope },
    );
  } catch (error) {
    return apiError(error instanceof Error ? error.message : "Service-account action failed.", 409);
  }
}
