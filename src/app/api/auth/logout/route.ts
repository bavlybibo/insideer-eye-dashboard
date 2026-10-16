import { getCorrelationId } from "@/lib/api/request";
import { validateMutationRequest } from "@/lib/api/mutation-security";
import { apiError, apiOk } from "@/lib/api/response";
import {
  getCurrentSessionToken,
  revokeSessionToken,
  SESSION_COOKIE_NAME,
  shouldUseSecureSessionCookie,
} from "@/lib/auth/session";

export async function POST(request: Request) {
  const correlationId = getCorrelationId(request);
  const mutationSecurity = validateMutationRequest(request);
  if (!mutationSecurity.ok) {
    return apiError(mutationSecurity.message, mutationSecurity.status, undefined, "ACCESS_DENIED", { correlationId });
  }

  const token = await getCurrentSessionToken();
  if (token) await revokeSessionToken(token);

  const response = apiOk({ success: true }, { source: "backend-core", correlationId });
  response.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: "",
    httpOnly: true,
    secure: shouldUseSecureSessionCookie(),
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}
