import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiError } from "@/lib/api/response";
import { userActionRequestSchema } from "@/schemas/user.schema";
import type { UserActionRequest } from "@/types/user-management";

export async function POST(request: Request) {
  const auth = await authorizeApi("users.manage", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const parsed = await parseJsonBody<UserActionRequest>(request, userActionRequestSchema);
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId: getCorrelationId(request) });
  return apiError(
    `${parsed.data.action.replaceAll("-", " ")} requires an authoritative Identity Provider. Endpoint-derived identities are read-only until Entra ID, Active Directory or LDAP is connected.`,
    409,
    { providerRequired: "Entra ID, Active Directory or LDAP", executed: false },
    "PROVIDER_UNAVAILABLE",
    { scope: auth.scope, correlationId: getCorrelationId(request) },
  );
}
