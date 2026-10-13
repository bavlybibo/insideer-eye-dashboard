import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody, parseRouteParams } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { agentApiError } from "@/lib/agents/http";
import { hasPermission } from "@/config/rbac";
import { agentRouteParamsSchema } from "@/schemas/agent-control-plane.schema";
import { operatorTechnicianApprovalSchema } from "@/schemas/agent-0191.schema";
import { approveTechnicianAccess, getAgent0191OperationalSnapshot } from "@/services/agent-0191.service";

export async function GET(request: Request, { params }: { params: Promise<{ agentId: string }> }) {
  const auth = await authorizeApi("support.view", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const correlationId = getCorrelationId(request);
  const route = parseRouteParams(await params, agentRouteParamsSchema);
  if (!route.ok)
    return apiError(route.message, 422, route.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  const snapshot = await getAgent0191OperationalSnapshot(auth.scope, route.data.agentId);
  return apiOk(snapshot.technicianAccess ?? null, { scope: auth.scope, correlationId, source: "backend-core" });
}

export async function POST(request: Request, { params }: { params: Promise<{ agentId: string }> }) {
  const auth = await authorizeApi("support.manage", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const correlationId = getCorrelationId(request);
  const route = parseRouteParams(await params, agentRouteParamsSchema);
  if (!route.ok)
    return apiError(route.message, 422, route.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  const parsed = await parseJsonBody(request, operatorTechnicianApprovalSchema, { maximumBytes: 16_000 });
  if (!parsed.ok)
    return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  const restartRequested = parsed.data.capabilities.includes("restart_agent");
  const remediationRequested =
    parsed.data.capabilities.includes("manage_patch_software") || parsed.data.capabilities.includes("run_self_healing");
  if (restartRequested && !hasPermission(auth.user.role, "agents.command.create"))
    return apiError("Restart Agent capability requires agents.command.create.", 403, undefined, "ACCESS_DENIED", {
      scope: auth.scope,
      correlationId,
    });
  if (remediationRequested && !hasPermission(auth.user.role, "remediation.manage"))
    return apiError(
      "Patch/software/self-healing technician capability requires remediation.manage.",
      403,
      undefined,
      "ACCESS_DENIED",
      { scope: auth.scope, correlationId },
    );
  try {
    return apiOk(
      await approveTechnicianAccess({
        scope: auth.scope,
        actor: auth.user,
        agentId: route.data.agentId,
        correlationId,
        ...parsed.data,
      }),
      { scope: auth.scope, correlationId, source: "backend-core" },
    );
  } catch (cause) {
    return agentApiError(cause, { scope: auth.scope, correlationId });
  }
}
