"use client";

import { API_CONTRACTS } from "@/config/api-contracts";
import { apiRequest } from "@/services/http-client";
import type { ApiEnvelope, ApiMutationResult } from "@/types/api";
import type { IntegrationActionInput, IntegrationConnector, IntegrationCreateInput, IntegrationWorkspace } from "@/types/data-fabric";

export async function refreshIntegrationWorkspace() {
  const response = await apiRequest<ApiEnvelope<IntegrationWorkspace>>(API_CONTRACTS.integrations.workspace);
  return response.data;
}

export async function createIntegration(input: IntegrationCreateInput) {
  const response = await apiRequest<ApiMutationResult<IntegrationConnector>>(API_CONTRACTS.integrations.workspace, { method: "POST", body: JSON.stringify(input) }, { idempotencyKey: crypto.randomUUID() });
  return response.data;
}

export async function runIntegrationAction(connectorId: string, input: IntegrationActionInput) {
  const response = await apiRequest<ApiMutationResult<unknown>>(API_CONTRACTS.integrations.actions(connectorId), { method: "POST", body: JSON.stringify(input) }, { idempotencyKey: crypto.randomUUID() });
  return response.data;
}
