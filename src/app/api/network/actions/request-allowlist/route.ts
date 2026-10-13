import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId } from "@/lib/api/request";
import { apiError } from "@/lib/api/response";

export async function POST(request: Request) {
  const auth = await authorizeApi("network.action.request_block", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  return apiError(
    "Domain allowlisting is not supported by the current privacy-safe Agent contract.",
    409,
    { requires: "Firewall/domain-control provider", executed: false },
    "PROVIDER_UNAVAILABLE",
    { source: "backend-core", scope: auth.scope, correlationId: getCorrelationId(request) },
  );
}
