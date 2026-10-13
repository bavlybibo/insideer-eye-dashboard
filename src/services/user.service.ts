import { DEFAULT_TESTED_AGENT_VERSION } from "@/lib/agents/config";
import "server-only";

import { userManagementDataSchema } from "@/schemas/user.schema";
import { endpointUserManagementData, getEndpointSnapshot } from "@/services/endpoint-intelligence.service";
import { mergeIamAndEndpointUsers } from "@/services/identity-link.service";
import { providerRequest } from "@/services/provider-http";
import { resolveExternalProviderMode } from "@/services/provider-mode";
import { getSupportSubjectSnapshot } from "@/services/support-query.service";
import type { EntityScope } from "@/types/tenancy";
import type { DirectoryUser, UserManagementData, UserManagementSummary } from "@/types/user-management";

function deriveSummary(data: UserManagementData): UserManagementSummary {
  const users = data.users;
  const activeUsers = users.filter((user) => user.status === "active");
  const privileged = users.filter((user) => user.privileged);
  const risky = users.filter((user) => user.riskLevel === "high" || user.riskLevel === "critical");
  const stale = users.filter((user) => user.status === "inactive" || user.lastActivityMinutes >= 30 * 24 * 60);
  const authenticated = activeUsers.filter((user) => user.verified);

  return {
    totalUsers: users.length,
    totalUsersDelta: 0,
    itTeam: users.filter((user) => user.role === "it_admin" || user.role === "it_operator").length,
    itTeamDelta: 0,
    socTeam: users.filter((user) => user.role === "soc_analyst").length,
    socTeamDelta: 0,
    privilegedAccounts: privileged.length,
    privilegedDelta: 0,
    staleAccess: stale.length,
    staleAccessDelta: 0,
    pendingInvites: data.invites.filter((invite) => invite.status === "pending").length,
    inviteDelta: 0,
    mfaCoverage: activeUsers.length === 0 ? 0 : Math.round((authenticated.length / activeUsers.length) * 100),
    mfaCoverageDelta: 0,
    riskyIdentities: risky.length,
    riskyIdentitiesDelta: 0,
    directorySyncHealth: data.metadata.truthState === "live" ? 100 : 0,
    approvalQueue: privileged.filter((user) => user.riskScore >= 45).length,
  };
}

function withDerivedSummary(data: UserManagementData): UserManagementData {
  return { ...data, summary: deriveSummary(data) };
}

function buildUnavailableData(detail: string): UserManagementData {
  const observedAt = new Date().toISOString();
  return {
    metadata: {
      mode: "api",
      truthState: "not-configured",
      label: "Identity provider not configured",
      detail,
      observedAt,
      directorySynchronizedAt: null,
      capabilities: { list: false, sync: false, invite: false, mutate: false, prepareActions: false, export: false },
    },
    summary: {
      totalUsers: 0,
      totalUsersDelta: 0,
      itTeam: 0,
      itTeamDelta: 0,
      socTeam: 0,
      socTeamDelta: 0,
      privilegedAccounts: 0,
      privilegedDelta: 0,
      staleAccess: 0,
      staleAccessDelta: 0,
      pendingInvites: 0,
      inviteDelta: 0,
      mfaCoverage: 0,
      mfaCoverageDelta: 0,
      riskyIdentities: 0,
      riskyIdentitiesDelta: 0,
      directorySyncHealth: 0,
      approvalQueue: 0,
    },
    users: [],
    invites: [],
    creationOptions: {
      departments: [],
      managers: [],
      roles: [],
      defaults: { employee: { department: "", role: "" }, team: { department: "", role: "" } },
    },
    teamCoverage: [],
    roleSummaries: [],
    filterOptions: { roles: [], departments: [], statuses: [] },
  };
}

async function fetchExternalDirectory(endpoint: string): Promise<UserManagementData> {
  const payload = await providerRequest<UserManagementData>({
    provider: "Identity Directory",
    url: endpoint,
    token: process.env.INSIDEER_IDENTITY_API_TOKEN?.trim() || undefined,
    timeoutMs: 10_000,
    retries: 2,
    maximumResponseBytes: 12 * 1024 * 1024,
    schema: userManagementDataSchema,
  });
  const observedAt = new Date().toISOString();
  return withDerivedSummary({
    ...payload,
    metadata: {
      ...payload.metadata,
      mode: "api",
      truthState: payload.metadata?.truthState === "stale" ? "stale" : "live",
      label: payload.metadata?.label || "Connected identity directory",
      detail: payload.metadata?.detail || "Identity data returned by the configured provider.",
      observedAt,
      directorySynchronizedAt: payload.metadata?.directorySynchronizedAt ?? observedAt,
      capabilities: {
        list: true,
        sync: Boolean(payload.metadata?.capabilities?.sync),
        invite: Boolean(payload.metadata?.capabilities?.invite),
        mutate: Boolean(payload.metadata?.capabilities?.mutate),
        prepareActions: true,
        export: true,
      },
    },
  });
}

function unifiedData(users: DirectoryUser[], endpointData: UserManagementData, observedAt: string): UserManagementData {
  const departments = [...new Set(users.map((user) => user.department).filter(Boolean))].sort();
  const roles = [...new Set(users.map((user) => user.roleLabel).filter(Boolean))].sort();
  return withDerivedSummary({
    ...endpointData,
    metadata: {
      mode: "unified",
      truthState: "live",
      label: "Unified IAM + endpoint identity",
      detail: `OIDC/SCIM/IAM remains authoritative for identity and account state. Native Agent ${DEFAULT_TESTED_AGENT_VERSION} enriches that identity with endpoint session, device, activity, risk, support and attended-support context. Unlinked endpoint identities remain visible without being promoted to directory accounts.`,
      observedAt,
      directorySynchronizedAt: observedAt,
      capabilities: { list: true, sync: true, invite: true, mutate: true, prepareActions: true, export: true },
    },
    users,
    creationOptions: {
      ...endpointData.creationOptions,
      departments,
      roles,
      defaults: {
        employee: { department: departments[0] ?? "Unassigned", role: "Employee User" },
        team: { department: departments[0] ?? "Unassigned", role: roles[0] ?? "IT Operator" },
      },
    },
    roleSummaries: roles.map((role) => ({
      id: role.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      name: role,
      members: users.filter((user) => user.roleLabel === role).length,
      description: "Enterprise IAM role with endpoint context layered separately.",
      permissions: [],
      builtIn: true,
    })),
    filterOptions: { roles, departments, statuses: ["active", "inactive", "suspended", "invited"] },
  });
}

async function attachSupportSummary(scope: EntityScope, users: DirectoryUser[]) {
  if (!(process.env.DATABASE_RUNTIME_URL || process.env.DATABASE_URL)) return users;
  try {
    const workspace = await getSupportSubjectSnapshot(scope, {
      iamUserIds: users.map((user) => user.identityContext?.iamUserId ?? ""),
      endpointKeys: users.flatMap((user) => user.identityContext?.endpointUserKeys ?? []),
      agentIds: users.flatMap((user) =>
        user.devices.map((device) => device.agentId).filter((value): value is string => Boolean(value)),
      ),
    });
    return users.map((user) => {
      const endpointKeys = user.identityContext?.endpointUserKeys ?? [];
      const agentIds = new Set(
        user.devices.map((device) => device.agentId).filter((value): value is string => Boolean(value)),
      );
      const tickets = workspace.tickets.filter(
        (ticket) =>
          ticket.iamUserId === user.identityContext?.iamUserId ||
          Boolean(ticket.endpointUserKey && endpointKeys.includes(ticket.endpointUserKey)) ||
          agentIds.has(ticket.agentId),
      );
      const ticketIds = new Set(tickets.map((ticket) => ticket.id));
      const sessions = workspace.sessions.filter((session) => ticketIds.has(session.ticketId));
      return {
        ...user,
        supportSummary: {
          openTickets: tickets.filter((ticket) => !["resolved", "closed"].includes(ticket.state)).length,
          unreadMessages: tickets.reduce((sum, ticket) => sum + ticket.unreadMessages, 0),
          requiresEmployeeAction: tickets.filter((ticket) => ticket.requiresEmployeeAction).length,
          activeRemoteSessions: sessions.filter((session) =>
            ["active", "paused", "waiting_for_consent"].includes(session.state),
          ).length,
          latestTicketId: tickets[0]?.id,
          recentSupportSessions: sessions.slice(0, 12).map((session) => ({
            id: session.id,
            ticketId: session.ticketId,
            state: session.state,
            accessLevel: session.accessLevel,
            provider: session.provider,
            observedAt:
              session.endedAt ?? session.pausedAt ?? session.startedAt ?? session.consentedAt ?? session.createdAt,
          })),
        },
      } satisfies DirectoryUser;
    });
  } catch {
    return users;
  }
}

export async function getUserManagementData(scope?: EntityScope): Promise<UserManagementData> {
  if (scope) {
    const snapshot = await getEndpointSnapshot(scope);
    const endpointData = endpointUserManagementData(snapshot);

    if (process.env.DATABASE_RUNTIME_URL || process.env.DATABASE_URL) {
      try {
        const merged = await mergeIamAndEndpointUsers(scope, snapshot);
        if (merged.users.some((user) => user.identityContext?.authority === "iam")) {
          const users = await attachSupportSummary(scope, merged.users);
          return unifiedData(users, endpointData, snapshot.observedAt);
        }
      } catch {
        // A directory migration/provider issue must not hide endpoint observations; external/IAM fallback continues below.
      }
    }

    const mode = resolveExternalProviderMode(process.env.INSIDEER_IDENTITY_PROVIDER, "Identity");
    const endpoint = process.env.INSIDEER_IDENTITY_API_URL?.trim();
    if (mode === "api" && endpoint) {
      try {
        return await fetchExternalDirectory(endpoint);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Identity provider request failed.";
        const data = buildUnavailableData(message);
        data.metadata.truthState = "error";
        data.metadata.label = "Identity provider unavailable";
        return data;
      }
    }

    if (snapshot.agents.length || snapshot.events.length) return endpointData;
  }

  const mode = resolveExternalProviderMode(process.env.INSIDEER_IDENTITY_PROVIDER, "Identity");
  const endpoint = process.env.INSIDEER_IDENTITY_API_URL?.trim();
  if (mode === "api" && endpoint) {
    try {
      return await fetchExternalDirectory(endpoint);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Identity provider request failed.";
      const data = buildUnavailableData(message);
      data.metadata.truthState = "error";
      data.metadata.label = "Identity provider unavailable";
      return data;
    }
  }

  return buildUnavailableData(
    "No canonical IAM directory, connected Native Agent identity activity or external identity provider is currently available.",
  );
}

export async function getDirectoryUserById(userId: string, scope?: EntityScope): Promise<DirectoryUser | null> {
  const data = await getUserManagementData(scope);
  const user = data.users.find((item) => item.id === decodeURIComponent(userId));
  return user ? structuredClone(user) : null;
}
