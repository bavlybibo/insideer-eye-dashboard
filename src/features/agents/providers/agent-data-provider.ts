import type {
  AgentBackendReadiness,
  AgentEnrollmentActionRequest,
  AgentEnrollmentContract,
  AgentEnrollmentRecord,
  AgentEnrollmentRequest,
  AgentManagementWorkspaceData,
  AgentRelease,
  AgentDetail,
} from "@/types/agent-management";

export interface AgentDataProvider {
  getWorkspace(): Promise<AgentManagementWorkspaceData>;
  getEnrollments(): Promise<AgentEnrollmentRecord[]>;
  getEnrollment(id: string): Promise<AgentEnrollmentRecord | null>;
  createEnrollment(input: AgentEnrollmentRequest): Promise<AgentEnrollmentContract>;
  requestEnrollmentAction(input: AgentEnrollmentActionRequest): Promise<unknown>;
  getReleases(): Promise<AgentRelease[]>;
  getBackendReadiness(): Promise<AgentBackendReadiness>;
  getAgentDetail?(id: string): Promise<AgentDetail | null>;
}
