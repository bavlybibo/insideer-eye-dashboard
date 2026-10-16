import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId } from "@/lib/api/request";
import { apiError } from "@/lib/api/response";

export async function POST(request: Request) {
  const auth = await authorizeApi("network.risk.accept", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  return apiError(
    "Risk acceptance requires a persistent exception and approval workflow that is not configured.",
    409,
    { requires: "Risk exception workflow provider", executed: false },
    "PROVIDER_UNAVAILABLE",
    { source: "backend-core", scope: auth.scope, correlationId: getCorrelationId(request) },
  );
}
