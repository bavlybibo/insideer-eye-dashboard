import { redirect } from "next/navigation";

import { PageContainer } from "@/components/layout/page-container";
import { hasPermission } from "@/config/rbac";
import { TeamRosterWorkspace } from "@/features/users/components/team-roster-workspace";
import { requirePagePermission } from "@/lib/auth/page-authorization";
import { getUserManagementData } from "@/services/user.service";

export const dynamic = "force-dynamic";

export default async function TeamPage() {
  const operator = await requirePagePermission("team.view");
  if (!operator) redirect("/login");
  if (!hasPermission(operator.role, "team.view")) redirect("/unauthorized");

  const directory = await getUserManagementData(operator);
  return (
    <PageContainer className="pb-14">
      <TeamRosterWorkspace observedAt={directory.metadata.observedAt} users={directory.users} />
    </PageContainer>
  );
}
