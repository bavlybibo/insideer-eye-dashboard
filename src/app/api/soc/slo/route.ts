import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { getSocSloSnapshot } from "@/services/soc/slo.service";

export async function GET(request: Request) {
  const auth = await authorizeApi("soc.view", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) {
    return apiError(
      auth.message,
      auth.status,
      undefined,
      auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED",
      { correlationId },
    );
  }
  const url = new URL(request.url);
  const windowMinutes = Number(url.searchParams.get("windowMinutes") ?? "60");
  return apiOk(
    await getSocSloSnapshot(auth.scope, windowMinutes),
    { scope: auth.scope, correlationId, source: "backend-core" },
  );
}
