import { authorizeApi } from "@/lib/api/auth";
import { parseJsonBody } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { sessionRevocationSchema } from "@/schemas/enterprise-security.schema";
import { listGovernedSessions, revokeGovernedSessions } from "@/services/platform/session-governance.service";
export async function GET(request: Request) {
  const auth = await authorizeApi("access.manage", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  return apiOk(await listGovernedSessions(auth.scope), { source: "backend-core", scope: auth.scope });
}
export async function POST(request: Request) {
  const auth = await authorizeApi("access.manage", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const parsed = await parseJsonBody(request, sessionRevocationSchema);
  if (!parsed.ok) return apiError("Invalid session revocation request.", 422, parsed.issues, "VALIDATION_FAILED");
  const input =
    parsed.data.action === "revoke_session"
      ? { sessionId: parsed.data.sessionId, reason: parsed.data.reason }
      : { userId: parsed.data.userId, reason: parsed.data.reason };
  return apiOk(await revokeGovernedSessions(auth.scope, input, auth.user.id), {
    source: "backend-core",
    scope: auth.scope,
  });
}
