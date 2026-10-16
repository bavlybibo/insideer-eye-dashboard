import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody, parseRouteParams } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { agentRouteParamsSchema } from "@/schemas/agent-control-plane.schema";
import { agentManagementMetadataUpdateSchema } from "@/schemas/agent-management-metadata.schema";
import {
  getAgentManagementMetadata,
  updateAgentManagementMetadata,
} from "@/services/agent-management-metadata.service";

export async function GET(request: Request, { params }: { params: Promise<{ agentId: string }> }) {
  const auth = await authorizeApi("agents.view", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const route = parseRouteParams(await params, agentRouteParamsSchema);
  if (!route.ok) return apiError(route.message, 422, route.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  return apiOk(await getAgentManagementMetadata(auth.scope, route.data.agentId), {
    scope: auth.scope,
    correlationId,
    source: "backend-core",
  });
}

export async function PATCH(request: Request, { params }: { params: Promise<{ agentId: string }> }) {
  const auth = await authorizeApi("agents.manage", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const route = parseRouteParams(await params, agentRouteParamsSchema);
  if (!route.ok) return apiError(route.message, 422, route.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  const parsed = await parseJsonBody(request, agentManagementMetadataUpdateSchema);
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  try {
    return apiOk(
      await updateAgentManagementMetadata(auth.scope, route.data.agentId, auth.user.id, correlationId, parsed.data),
      { scope: auth.scope, correlationId, source: "backend-core" },
    );
  } catch (cause) {
    if (cause instanceof Error && cause.message === "AGENT_METADATA_VERSION_CONFLICT") {
      return apiError("Agent metadata changed in another session. Refresh and review before retrying.", 409, undefined, "VERSION_CONFLICT", { scope: auth.scope, correlationId });
    }
    throw cause;
  }
}
