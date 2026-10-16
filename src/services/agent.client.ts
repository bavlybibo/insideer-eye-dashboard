"use client";

import { API_CONTRACTS } from "@/config/api-contracts";
import { apiRequest } from "@/services/http-client";
import type { ApiEnvelope, ApiMutationResult } from "@/types/api";
import type {
  AgentManagementMetadata,
  AgentManagementMetadataUpdate,
} from "@/types/agent-management-metadata";
import type {
  AgentEnrollmentActionRequest,
  AgentEnrollmentContract,
  AgentEnrollmentRequest,
} from "@/types/agent-management";

export async function createAgentEnrollment(input: AgentEnrollmentRequest) {
  const response = await apiRequest<ApiMutationResult<AgentEnrollmentContract>>(
    API_CONTRACTS.agents.enrollments,
    {
      method: "POST",
      body: JSON.stringify(input),
      headers: { "Idempotency-Key": input.idempotencyKey },
    },
  );
  return response.data;
}

export async function requestAgentEnrollmentAction(input: AgentEnrollmentActionRequest) {
  const response = await apiRequest<ApiMutationResult<Record<string, unknown>>>(
    API_CONTRACTS.agents.enrollmentActions(input.enrollmentId),
    {
      method: "POST",
      body: JSON.stringify(input),
      headers: { "Idempotency-Key": input.idempotencyKey },
    },
  );
  return response.data;
}

export async function getAgentManagementMetadata(agentId: string) {
  const response = await apiRequest<ApiEnvelope<AgentManagementMetadata | null>>(
    API_CONTRACTS.agents.metadata(agentId),
    { cache: "no-store" },
  );
  return response.data;
}

export async function updateAgentManagementMetadata(
  agentId: string,
  input: AgentManagementMetadataUpdate,
) {
  const response = await apiRequest<ApiEnvelope<AgentManagementMetadata>>(
    API_CONTRACTS.agents.metadata(agentId),
    { method: "PATCH", body: JSON.stringify(input) },
  );
  return response.data;
}
