import { redirect } from "next/navigation";

import { hasPermission } from "@/config/rbac";
import { IamAdminWorkspace } from "@/features/iam-admin/iam-admin-workspace";
import { requirePagePermission } from "@/lib/auth/page-authorization";
import { getIamAdminSnapshot } from "@/services/iam/iam-admin.service";

export const dynamic = "force-dynamic";

export default async function IdentityAccessPage({
  params,
}: {
  params: Promise<{ view?: string[] }>;
}) {
  const operator = await requirePagePermission("access.view");
  if (!operator) redirect("/login");
  if (!hasPermission(operator.role, "access.view")) redirect("/unauthorized");
  const { view = [] } = await params;
  const snapshot = await getIamAdminSnapshot(operator);
  return (
    <IamAdminWorkspace
      canManageAccess={hasPermission(operator.role, "access.manage")}
      canManageServiceAccounts={hasPermission(operator.role, "service_accounts.manage")}
      snapshot={snapshot}
      view={view}
    />
  );
}
