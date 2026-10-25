import "server-only";

import { z } from "zod";

import { API_CONTRACTS } from "@/config/api-contracts";
import type { AgentDataProvider } from "@/features/agents/providers/agent-data-provider";
import {
  agentBackendReadinessSchema,
  agentEnrollmentContractSchema,
  agentEnrollmentRecordSchema,
  agentManagementWorkspaceDataSchema,
  agentReleaseSchema,
} from "@/schemas/agent-management.schema";
import { apiEnvelopeSchema, apiMutationEnvelopeSchema } from "@/schemas/common.schema";
import { serverApiRequest } from "@/services/server-api";
import type { ApiEnvelope, ApiMutationResult } from "@/types/api";
import type {
  AgentBackendReadiness,
  AgentEnrollmentActionRequest,
  AgentEnrollmentContract,
  AgentEnrollmentRecord,
  AgentEnrollmentRequest,
  AgentManagementWorkspaceData,
  AgentRelease,
} from "@/types/agent-management";

export class ApiAgentDataProvider implements AgentDataProvider {
  async getWorkspace() {
    const response = await serverApiRequest<ApiEnvelope<AgentManagementWorkspaceData>>(
      API_CONTRACTS.agents.workspace,
      {},
      { schema: apiEnvelopeSchema(agentManagementWorkspaceDataSchema) },
    );
    return response.data;
  }

  async getEnrollments() {
    const response = await serverApiRequest<ApiEnvelope<AgentEnrollmentRecord[]>>(
      API_CONTRACTS.agents.enrollments,
      {},
      { schema: apiEnvelopeSchema(z.array(agentEnrollmentRecordSchema)) },
    );
    return response.data;
  }

  async getEnrollment(id: string) {
    try {
      const response = await serverApiRequest<ApiEnvelope<AgentEnrollmentRecord>>(
        API_CONTRACTS.agents.enrollment(id),
        {},
        { schema: apiEnvelopeSchema(agentEnrollmentRecordSchema) },
      );
      return response.data;
    } catch {
      return null;
    }
  }

  async createEnrollment(input: AgentEnrollmentRequest) {
    const response = await serverApiRequest<ApiMutationResult<AgentEnrollmentContract>>(
      API_CONTRACTS.agents.enrollments,
      { method: "POST", body: JSON.stringify(input) },
      { schema: apiMutationEnvelopeSchema(agentEnrollmentContractSchema) },
    );
    if (!response.data.resource) {
      throw new Error("Agent enrollment response did not include a contract.");
    }
    return response.data.resource;
  }

  requestEnrollmentAction(input: AgentEnrollmentActionRequest) {
    return serverApiRequest(API_CONTRACTS.agents.enrollmentActions(input.enrollmentId), {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  async getReleases() {
    const response = await serverApiRequest<ApiEnvelope<AgentRelease[]>>(
      API_CONTRACTS.agents.releases,
      {},
      { schema: apiEnvelopeSchema(z.array(agentReleaseSchema)) },
    );
    return response.data;
  }

  async getBackendReadiness() {
    const response = await serverApiRequest<ApiEnvelope<AgentBackendReadiness>>(
      API_CONTRACTS.agents.backendReadiness,
      {},
      { schema: apiEnvelopeSchema(agentBackendReadinessSchema) },
    );
    return response.data;
  }
}
