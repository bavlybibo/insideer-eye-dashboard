import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { listPolicyRollouts, listPolicyVersions } from "@/services/soc/policy.service";

export async function GET(request: Request) {
  const auth = await authorizeApi("policies.view", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const policyId = new URL(request.url).searchParams.get("policyId") ?? undefined;
  const [versions, rollouts] = await Promise.all([
    listPolicyVersions(auth.scope, policyId),
    listPolicyRollouts(auth.scope, policyId),
  ]);
  return apiOk({ versions, rollouts }, { scope: auth.scope, correlationId, source: "backend-core" });
}
