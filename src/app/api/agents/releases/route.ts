import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { getAgentWorkspace } from "@/services/agent-control-plane.service";

export async function GET(request: Request) {
  const auth = await authorizeApi("agents.release.view", request);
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

  const releases = (await getAgentWorkspace(auth.scope)).releases;
  return apiOk(releases, {
    scope: auth.scope,
    correlationId,
    source: "backend-core",
    pagination: { page: 1, pageSize: releases.length, total: releases.length },
  });
}
