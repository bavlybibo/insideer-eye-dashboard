import { authenticateApi } from "@/lib/api/auth";
import { getCorrelationId } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";

export async function GET(request: Request) {
  const auth = await authenticateApi(request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  return apiOk({
    id: auth.user.id,
    name: auth.user.name,
    email: auth.user.email,
    role: auth.user.role,
    scope: auth.scope,
    source: "authenticated_session",
    limitations: ["No external identity directory profile is connected."],
  }, { source: "backend-core", scope: auth.scope, correlationId: getCorrelationId(request) });
}
