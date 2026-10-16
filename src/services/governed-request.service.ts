import "server-only";

import { governedRequestRepository } from "@/repositories/governed-request.repository";
import { RepositoryError } from "@/repositories/repository-error";
import type {
  ActorReference,
  CreateGovernedRequestInput,
  GovernedRequestQuery,
  ScopeReference,
  UpdateGovernedRequestInput,
} from "@/types/decision-control-plane";
import type { SessionUser, UserRole } from "@/types/user";

function actorFromUser(user: SessionUser): ActorReference {
  return { id: user.id, displayName: user.name, type: "user", role: user.role };
}

export const governedRequestService = {
  async create(
    input: CreateGovernedRequestInput,
    user: SessionUser,
    scope: ScopeReference,
  ): Promise<Awaited<ReturnType<typeof governedRequestRepository.create>>> {
    void input;
    void user;
    void scope;
    throw new RepositoryError(
      "PROVIDER_UNAVAILABLE",
      "Legacy governed requests are disabled. Use the live Alert Center and supported Agent command controls.",
      { href: "/alerts", executed: false },
    );
  },

  async getById(requestId: string, scope: ScopeReference) {
    return governedRequestRepository.getById(requestId, scope);
  },

  async list(query: GovernedRequestQuery) {
    return governedRequestRepository.list(query);
  },

  async update(
    requestId: string,
    input: UpdateGovernedRequestInput,
    version: number,
    user: SessionUser,
    scope: ScopeReference,
  ) {
    return governedRequestRepository.update(requestId, input, version, scope);
  },

  async transition(
    requestId: string,
    to: Parameters<typeof governedRequestRepository.transition>[1]["to"],
    reason: string | undefined,
    version: number,
    user: SessionUser,
    scope: ScopeReference,
  ) {
    return governedRequestRepository.transition(
      requestId,
      { to, reason, actor: actorFromUser(user) },
      version,
      scope,
    );
  },

  actorFromUser,
};

export function governedRequestQueryFromScope(
  role: UserRole,
  scope: ScopeReference,
  query: Omit<GovernedRequestQuery, "tenantId" | "environmentId">,
): GovernedRequestQuery {
  void role;
  return { ...query, tenantId: scope.tenantId, environmentId: scope.environmentId };
}
