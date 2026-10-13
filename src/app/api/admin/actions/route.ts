import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId } from "@/lib/api/request";
import { apiError } from "@/lib/api/response";
export async function POST(request: Request) { const auth = await authorizeApi("organization.manage", request); if (!auth.ok) return apiError(auth.message, auth.status); return apiError("Organization changes are disabled until an authoritative organization/directory provider is configured.", 409, { configured: false, executed: false }, "PROVIDER_UNAVAILABLE", { source: "backend-core", scope: auth.scope, correlationId: getCorrelationId(request) }); }
