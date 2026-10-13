import "server-only";

import { DEFAULT_ENTITY_SCOPE } from "@/config/tenant-defaults";
import type { AgentDataProvider } from "@/features/agents/providers/agent-data-provider";
import {
  cancelAgentEnrollment,
  createAgentEnrollment,
  getAgentBackendReadiness,
  getAgentDetail,
  getAgentEnrollment,
  getAgentWorkspace,
  listAgentEnrollments,
} from "@/services/agent-control-plane.service";
import type { AgentEnrollmentActionRequest, AgentEnrollmentRequest } from "@/types/agent-management";
import type { EntityScope } from "@/types/tenancy";
import type { SessionUser } from "@/types/user";

const SYSTEM_ACTOR: Pick<SessionUser, "id" | "name" | "role"> = {
  id: "system_agent_provider",
  name: "Agent Provider",
  role: "super_admin",
};

export class CoreAgentDataProvider implements AgentDataProvider {
  constructor(private readonly scope: EntityScope = DEFAULT_ENTITY_SCOPE) {}
  getWorkspace() { return getAgentWorkspace(this.scope); }
  getEnrollments() { return listAgentEnrollments(this.scope); }
  getEnrollment(id: string) { return getAgentEnrollment(this.scope, id); }
  createEnrollment(input: AgentEnrollmentRequest) { return createAgentEnrollment({ scope: this.scope, actor: SYSTEM_ACTOR, request: input, correlationId: crypto.randomUUID() }); }
  requestEnrollmentAction(input: AgentEnrollmentActionRequest) {
    if (input.action !== "cancel") return getAgentEnrollment(this.scope, input.enrollmentId);
    return cancelAgentEnrollment({ scope: this.scope, enrollmentId: input.enrollmentId, actorId: SYSTEM_ACTOR.id, reason: input.reason, correlationId: crypto.randomUUID() });
  }
  async getReleases() { return (await getAgentWorkspace(this.scope)).releases; }
  async getBackendReadiness() { return getAgentBackendReadiness(this.scope); }
  getAgentDetail(id: string) { return getAgentDetail(this.scope, id); }
}
