import { hasPermission } from "@/config/rbac";
import { authenticateApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiAccepted, apiError } from "@/lib/api/response";
import { getAgentControlPlaneRepository } from "@/repositories/agent-control-plane.repository.factory";
import { deviceActionRequestSchema } from "@/schemas/device.schema";
import { createAgentCommand } from "@/services/agent-control-plane.service";
import type { AgentCommandCreateInput } from "@/types/agent-control-plane";
import type { Permission } from "@/types/auth";
import type { DeviceActionRequest } from "@/types/device";

const mapping: Partial<Record<DeviceActionRequest["action"], AgentCommandCreateInput["commandType"]>> = {
  scan: "run_connection_test",
  "collect-logs": "collect_snapshot",
  "flush-queue": "flush_event_queue",
  "restart-agent": "restart_agent",
  "request-update": "refresh_policy",
  isolate: "isolate_network",
  release: "release_network",
};

export async function POST(request: Request) {
  const auth = await authenticateApi(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, undefined, { correlationId: getCorrelationId(request) });
  const parsed = await parseJsonBody<DeviceActionRequest>(request, deviceActionRequestSchema);
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId: getCorrelationId(request) });
  const requiredPermission: Permission = parsed.data.action === "isolate" || parsed.data.action === "release" ? "devices.isolate" : "devices.manage";
  if (!hasPermission(auth.user.role, requiredPermission)) return apiError("The current role does not have permission for this operation.", 403, { requiredPermission }, "ACCESS_DENIED", { scope: auth.scope, correlationId: getCorrelationId(request) });
  const commandType = mapping[parsed.data.action];
  if (!commandType) return apiError(`${parsed.data.action.replaceAll("-", " ")} is not a supported typed Agent action. Use a connected authoritative provider for this operation.`, 409, { supported: Object.keys(mapping) }, "RESOURCE_NOT_FOUND", { scope: auth.scope, correlationId: getCorrelationId(request) });
  const repository = getAgentControlPlaneRepository();
  const commands = [];
  for (const deviceId of parsed.data.targets) {
    const agent = await repository.getAgentByDeviceId(auth.scope, deviceId);
    if (!agent) return apiError(`No managed Agent is associated with device ${deviceId}.`, 404, undefined, "RESOURCE_NOT_FOUND", { scope: auth.scope, correlationId: getCorrelationId(request) });
    commands.push(await createAgentCommand({ scope: auth.scope, agentId: agent.id, actor: auth.user, correlationId: getCorrelationId(request), command: { commandType, reason: parsed.data.reason, idempotencyKey: `${parsed.data.idempotencyKey}:${deviceId}`, expiresInMinutes: 30, parameters: commandType === "isolate_network" ? { autoReleaseSeconds: 300 } : {} } }));
  }
  return apiAccepted(`${commandType.replaceAll("_", " ")} queued for ${commands.length} authenticated Agent${commands.length === 1 ? "" : "s"}.`, commands, { correlationId: getCorrelationId(request), scope: auth.scope, source: "backend-core" });
}
