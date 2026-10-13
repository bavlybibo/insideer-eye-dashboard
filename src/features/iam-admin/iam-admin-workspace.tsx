"use client";

import { PageContainer } from "@/components/layout/page-container";
import type { IamAdminSnapshot } from "@/types/iam-admin";
import { Assignments, Sessions } from "./iam-admin-assignments-sessions";
import { Audit } from "./iam-admin-audit";
import { Groups, Roles } from "./iam-admin-groups-roles";
import { Providers, ServiceAccounts } from "./iam-admin-providers-service-accounts";
import { AdminNav, Missing, ModeHeader, Overview } from "./iam-admin-shared";
import { UserDetail } from "./iam-admin-user-detail";
import { UsersDirectory } from "./iam-admin-users-directory";

export function IamAdminWorkspace({
  snapshot,
  view,
  canManageAccess,
  canManageServiceAccounts,
}: {
  snapshot: IamAdminSnapshot;
  view: string[];
  canManageAccess: boolean;
  canManageServiceAccounts: boolean;
}) {
  const section = view[0] ?? "";
  const selectedId = view[1] ? decodeURIComponent(view[1]) : undefined;
  return (
    <PageContainer className="overflow-x-hidden pb-14">
      <ModeHeader snapshot={snapshot} />
      <AdminNav active={section} />
      {section === "" ? (
        <Overview snapshot={snapshot} />
      ) : section === "users" ? (
        selectedId ? (
          <UserDetail principalId={selectedId} snapshot={snapshot} />
        ) : (
          <UsersDirectory snapshot={snapshot} />
        )
      ) : section === "groups" ? (
        <Groups groupId={selectedId} snapshot={snapshot} />
      ) : section === "roles" ? (
        <Roles roleId={selectedId} snapshot={snapshot} />
      ) : section === "assignments" ? (
        <Assignments canManageAccess={canManageAccess} snapshot={snapshot} />
      ) : section === "sessions" ? (
        <Sessions canManageAccess={canManageAccess} snapshot={snapshot} />
      ) : section === "identity-providers" ? (
        <Providers providerId={selectedId} snapshot={snapshot} />
      ) : section === "service-accounts" ? (
        <ServiceAccounts canManage={canManageServiceAccounts} snapshot={snapshot} />
      ) : section === "audit" ? (
        <Audit events={snapshot.audit} />
      ) : (
        <Missing label="administration view" />
      )}
    </PageContainer>
  );
}
