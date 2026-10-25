"use client";

import { API_CONTRACTS } from "@/config/api-contracts";
import { apiRequest } from "@/services/http-client";
import type { ApiMutationResult } from "@/types/control-plane";
import type { IncidentCaseActionRequest } from "@/types/incident-case";

export async function requestIncidentCaseAction(incidentId: string, request: IncidentCaseActionRequest) {
  const response = await apiRequest<ApiMutationResult<IncidentCaseActionRequest>>(
    API_CONTRACTS.soc.incidentCaseActions(incidentId),
    { method: "POST", body: JSON.stringify(request) },
    { idempotencyKey: crypto.randomUUID() },
  );
  return response.data;
}
