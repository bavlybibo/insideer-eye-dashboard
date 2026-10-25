"use client";

import { API_CONTRACTS } from "@/config/api-contracts";
import { apiRequest } from "@/services/http-client";
import type { ApiMutationResult } from "@/types/control-plane";
import type { DeviceAction, DeviceActionRequest } from "@/types/device";

export async function executeDeviceAction(
  action: DeviceAction,
  deviceIds: string[],
  reason: string,
) {
  const request: DeviceActionRequest = {
    action,
    targets: deviceIds,
    reason,
    idempotencyKey: crypto.randomUUID(),
    requestedAt: new Date().toISOString(),
    expectedImpact: {
      affectedTargets: deviceIds.length,
      serviceInterruption:
        action === "isolate" || action === "restart-agent" ? "medium" : "low",
      reversible: action !== "collect-logs",
    },
  };

  const response = await apiRequest<ApiMutationResult<DeviceActionRequest>>(
    API_CONTRACTS.devices.actions,
    {
      method: "POST",
      body: JSON.stringify(request),
    },
    { idempotencyKey: request.idempotencyKey },
  );

  return response.data;
}
