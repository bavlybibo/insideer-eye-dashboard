import { hasPermission } from "@/config/rbac";
import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseRouteParams } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { missingCapabilitiesForAgentCommand } from "@/lib/agents/capabilities";
import { agentApiError } from "@/lib/agents/http";
import { getAgentControlPlaneRepository } from "@/repositories/agent-control-plane.repository.factory";
import { agentRouteParamsSchema } from "@/schemas/agent-control-plane.schema";
import type { AgentCommandType } from "@/types/agent-control-plane";

const usbCommands = [
  "restrict_usb_storage",
  "restore_usb_storage",
  "set_removable_read_only",
  "restore_removable_write_access",
  "disable_usb_device",
  "enable_usb_device",
] as const satisfies readonly AgentCommandType[];

export async function GET(request: Request, { params }: { params: Promise<{ agentId: string }> }) {
  const auth = await authorizeApi("agents.view", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) {
    return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", {
      correlationId,
    });
  }

  const route = parseRouteParams(await params, agentRouteParamsSchema);
  if (!route.ok) {
    return apiError(route.message, 422, route.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  }

  try {
    const repository = getAgentControlPlaneRepository();
    const agent = await repository.getAgent(auth.scope, route.data.agentId);
    if (!agent) {
      return apiError("Agent not found.", 404, undefined, "AGENT_NOT_FOUND", { scope: auth.scope, correlationId });
    }
    const [latestHeartbeat, policy] = await Promise.all([
      repository.listHeartbeats(auth.scope, agent.id, 1).then((items) => items[0]),
      repository.getPolicy(auth.scope, agent.id),
    ]);
    const capabilityActions = Object.fromEntries(
      usbCommands.map((command) => [command, missingCapabilitiesForAgentCommand(agent, command).length === 0]),
    ) as Record<(typeof usbCommands)[number], boolean>;
    const policyActions = policy
      ? {
          restrict_usb_storage: policy.dashboardControls.allowRestrictUsbStorage,
          restore_usb_storage: policy.dashboardControls.allowRestoreUsbStorage,
          set_removable_read_only: policy.dashboardControls.allowSetRemovableReadOnly,
          restore_removable_write_access: policy.dashboardControls.allowRestoreRemovableWriteAccess,
          disable_usb_device: policy.dashboardControls.allowDisableUsbDevice,
          enable_usb_device: policy.dashboardControls.allowEnableUsbDevice,
        }
      : Object.fromEntries(usbCommands.map((command) => [command, false]));
    const eligibleActions = Object.fromEntries(
      usbCommands.map((command) => {
        const deviceControlEligible =
          command === "set_removable_read_only"
            ? Boolean(policy?.deviceControls.allowRemovableReadOnly)
            : command === "disable_usb_device"
              ? Boolean(policy?.deviceControls.allowPerDeviceUsbControl)
              : true;
        return [command, capabilityActions[command] && Boolean(policyActions[command]) && deviceControlEligible];
      }),
    );

    return apiOk(
      {
        truthClass: "AUTHORITATIVE_CURRENT_STATE" as const,
        availability: latestHeartbeat?.usbInventory ? ("available" as const) : ("unavailable" as const),
        statement: latestHeartbeat?.usbInventory
          ? "Current USB state comes from the latest bounded Agent device-inventory reconciliation."
          : "This Agent has not reported the versioned current USB inventory contract. Event history is not used as a substitute.",
        inventory: latestHeartbeat?.usbInventory,
        endpoint: {
          agentId: agent.id,
          hostname: agent.hostname,
          status: agent.status,
          policyState: agent.policyState,
        },
        permission: { canCreateCommand: hasPermission(auth.user.role, "agents.command.create") },
        provider: {
          inventoryReady: agent.capabilities.includes("usb_port_monitoring") && Boolean(latestHeartbeat?.usbInventory),
          responseReady: agent.capabilities.includes("removable_device_control"),
        },
        policy: policy
          ? {
              configured: agent.policyState === "acknowledged",
              approvedDeviceHashes: policy.deviceControls.approvedUsbDeviceHashes,
              observeUnknownStorage: policy.deviceControls.observeUnknownUsbStorage,
              blockUnknownStorage: policy.deviceControls.blockUnknownUsbStorage,
              removableReadOnlyEligible: policy.deviceControls.allowRemovableReadOnly,
              perDeviceControlEligible: policy.deviceControls.allowPerDeviceUsbControl,
              capabilityActions,
              policyActions,
              eligibleActions,
              denyList: "unavailable" as const,
              classRules: "storage_only" as const,
              scope: "endpoint" as const,
            }
          : undefined,
      },
      { scope: auth.scope, correlationId, source: "backend-core" },
    );
  } catch (cause) {
    return agentApiError(cause, { scope: auth.scope, correlationId });
  }
}
