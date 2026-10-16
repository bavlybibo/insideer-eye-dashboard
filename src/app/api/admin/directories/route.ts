import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
export async function GET(request: Request) { const auth = await authorizeApi("organization.view", request); if (!auth.ok) return apiError(auth.message, auth.status); const endpoint = process.env.INSIDEER_IDENTITY_API_URL?.trim(); return apiOk({ configured: Boolean(endpoint), directories: endpoint ? [{ id: "configured-identity-provider", kind: "external", endpointConfigured: true, state: "configured" }] : [], detail: endpoint ? "An external identity endpoint is configured." : "No Entra ID, AD, LDAP or HR directory is configured." }, { source: "backend-core", scope: auth.scope, correlationId: getCorrelationId(request) }); }
