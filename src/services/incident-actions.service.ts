"use client";

import { API_CONTRACTS } from "@/config/api-contracts";
import { apiRequest } from "@/services/http-client";
import type { ApiMutationResult } from "@/types/control-plane";
import type { IncidentActionRequest } from "@/types/incident";

export type { IncidentActionRequest } from "@/types/incident";

export async function requestIncidentAction(request: IncidentActionRequest) {
  const idempotencyKey = request.idempotencyKey ?? crypto.randomUUID();
  const payload = { ...request, idempotencyKey };
  const response = await apiRequest<ApiMutationResult<IncidentActionRequest>>(
    API_CONTRACTS.incidents.actions,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
    { idempotencyKey },
  );

  return response.data;
}
