import { redirect } from "next/navigation";

import { PageContainer } from "@/components/layout/page-container";
import { hasPermission } from "@/config/rbac";
import { SupportWorkspaceView } from "@/features/support/support-workspace";
import { requirePagePermission } from "@/lib/auth/page-authorization";
import { getMostRecentSupportTicketIdForIamUser, getSupportQueuePage, getSupportTicketDetail } from "@/services/support-query.service";

export const dynamic = "force-dynamic";

export default async function SupportPage({ searchParams }: { searchParams: Promise<{ incident?: string; user?: string }> }) {
  const operator = await requirePagePermission("support.view");
  if (!operator) redirect("/login");
  if (!hasPermission(operator.role, "support.view")) redirect("/unauthorized");

  const context = await searchParams;
  const initialFilter = context.incident ? "needs_employee" as const : "all" as const;
  const queue = await getSupportQueuePage(operator, { filter: initialFilter, limit: 50 });
  const contextualTicketId = context.user ? await getMostRecentSupportTicketIdForIamUser(operator, context.user) : undefined;
  const initialTicketId = contextualTicketId ?? queue.items[0]?.ticket.id;
  const detail = initialTicketId ? await getSupportTicketDetail(operator, initialTicketId) ?? undefined : undefined;

  return (
    <PageContainer className="pb-14">
      <SupportWorkspaceView
        initialQueue={queue}
        initialDetail={detail}
        canMessage={hasPermission(operator.role, "support.message")}
        canAssign={hasPermission(operator.role, "support.assign")}
        canNote={hasPermission(operator.role, "support.note")}
        canResolve={hasPermission(operator.role, "support.resolve")}
        canEscalate={hasPermission(operator.role, "support.escalate")}
        canRemoteView={hasPermission(operator.role, "support.remote.view")}
        canRemoteControl={hasPermission(operator.role, "support.remote.control")}
        canRemoteElevation={hasPermission(operator.role, "support.remote.elevation")}
        canRemoteItAction={hasPermission(operator.role, "support.remote.it_action")}
        canEndRemote={hasPermission(operator.role, "support.remote.end")}
        contextIncidentId={context.incident}
        environmentId={operator.environmentId}
      />
    </PageContainer>
  );
}
