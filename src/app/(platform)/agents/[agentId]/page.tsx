import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { hasPermission } from "@/config/rbac";
import { AgentDetailWorkspace } from "@/features/agents/components/agent-detail-workspace";
import { requirePagePermission } from "@/lib/auth/page-authorization";
import { commandSigningPosture } from "@/lib/agents/command-trust";
import { getAgentDetail } from "@/services/agent-control-plane.service";
import { getAgent0191OperationalSnapshot } from "@/services/agent-0191.service";
import { getSupportForUser } from "@/services/support-query.service";
import type { AgentSupportContext } from "@/types/support";
import type { DetailTab } from "@/features/agents/components/agent-detail-shared";

export const metadata: Metadata = { title: "Agent Detail" };

const detailTabs = new Set<DetailTab>([
  "overview",
  "sensors",
  "operations",
  "activity",
  "policy",
  "commands",
  "management",
  "support",
  "privacy",
]);

export default async function AgentDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ agentId: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const user = await requirePagePermission("agents.view");
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "agents.view")) redirect("/unauthorized");
  const { agentId } = await params;
  const requestedTab = (await searchParams).tab;
  const initialTab = requestedTab && detailTabs.has(requestedTab as DetailTab) ? (requestedTab as DetailTab) : "overview";
  const detail = await getAgentDetail(user, agentId);
  if (!detail) notFound();
  const agent0191 = await getAgent0191OperationalSnapshot(user, agentId);
  const canViewSupport = hasPermission(user.role, "support.view");
  let support: AgentSupportContext | undefined;
  if (canViewSupport && (process.env.DATABASE_RUNTIME_URL || process.env.DATABASE_URL)) {
    try {
      const workspace = await getSupportForUser(user, "", [], [agentId]);
      const tickets = workspace.tickets;
      const sessions = workspace.sessions;
      support = {
        tickets,
        messages: workspace.messages,
        sessions,
        summary: {
          openTickets: tickets.filter((ticket) => !["resolved", "closed"].includes(ticket.state)).length,
          needsEmployee: tickets.filter((ticket) => ticket.requiresEmployeeAction).length,
          activeSessions: sessions.filter((session) => ["active", "paused", "waiting_for_consent"].includes(session.state)).length,
          unread: tickets.reduce((sum, ticket) => sum + ticket.unreadMessages, 0),
        },
        commandTrust: commandSigningPosture(),
      };
    } catch { support = undefined; }
  }
  return <AgentDetailWorkspace initial={detail} initialTab={initialTab === "support" && !support ? "overview" : initialTab} agent0191={agent0191} canApproveTechnician={process.env.AGENT_PILOT_ROSTER === undefined && hasPermission(user.role, "support.manage")} canManageEndpoint={process.env.AGENT_PILOT_ROSTER === undefined && hasPermission(user.role, "remediation.manage")} canCreateCommand={process.env.AGENT_PILOT_ROSTER === undefined && hasPermission(user.role, "agents.command.create")} canManageAgent={process.env.AGENT_PILOT_ROSTER === undefined && hasPermission(user.role, "agents.manage")} support={support} />;
}
