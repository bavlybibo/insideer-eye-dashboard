"use client";

import { AlertTriangle, ArrowLeft, ArrowRight } from "lucide-react";
import Link from "next/link";

import { StatusLabel } from "@/components/ui/badge";
import type { IamAdminGroup, IamAdminPermission, IamAdminRole, IamAdminSnapshot } from "@/types/iam-admin";
import { AssignmentTable } from "./iam-admin-user-detail";
import { base, Empty, Missing, Pane, PaneHeader, stateTone, Table, when } from "./iam-admin-shared";

export function Groups({ snapshot, groupId }: { snapshot: IamAdminSnapshot; groupId?: string }) {
  if (groupId) return <GroupDetail snapshot={snapshot} groupId={groupId} />;
  return (
    <Pane className="mt-4">
      <PaneHeader
        title="Groups"
        detail="Directory ownership controls membership editability; INSIDEER EYE role assignments remain a separate relation."
      />
      <Table<IamAdminGroup>
        columns={[
          {
            key: "group",
            header: "Group",
            priority: "primary",
            cell: (group) => (
              <>
                <strong>{group.displayName}</strong>
                <span className="block text-xs text-muted-foreground">{group.externalId ?? group.id}</span>
              </>
            ),
          },
          {
            key: "source",
            header: "Source",
            cell: (group) => (
              <>
                {group.source}
                <span className="block text-xs text-muted-foreground">{group.providerName ?? "Local product"}</span>
              </>
            ),
          },
          {
            key: "ownership",
            header: "Ownership",
            cell: (group) => (
              <>
                <StatusLabel tone={group.ownership === "EXTERNAL" ? "info" : "neutral"}>{group.ownership}</StatusLabel>
                {group.ownership === "EXTERNAL" ? (
                  <span className="block text-xs text-muted-foreground">Membership read only</span>
                ) : null}
              </>
            ),
          },
          { key: "members", header: "Members", cell: (group) => group.members.length },
          { key: "assignments", header: "Role assignments", cell: (group) => group.assignments.length },
          { key: "revision", header: "Revision", cell: (group) => group.authorityRevision },
          {
            key: "open",
            header: <span className="sr-only">Open</span>,
            cell: (group) => (
              <Link
                aria-label={`Open ${group.displayName}`}
                className="grid size-8 place-items-center hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70"
                href={`${base}/groups/${encodeURIComponent(group.id)}`}
              >
                <ArrowRight className="size-4" />
              </Link>
            ),
          },
        ]}
        empty="No groups are present in this tenant."
        getRowKey={(group) => group.id}
        label="IAM groups"
        rows={snapshot.groups}
      />
    </Pane>
  );
}

export function GroupDetail({ snapshot, groupId }: { snapshot: IamAdminSnapshot; groupId: string }) {
  const group = snapshot.groups.find((item) => item.id === groupId);
  if (!group) return <Missing label="group" />;
  return (
    <div className="mt-4 grid gap-4">
      <div>
        <Link className="inline-flex items-center gap-2 text-xs font-semibold text-primary" href={`${base}/groups`}>
          <ArrowLeft className="size-4" />
          Groups
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h2 className="text-xl font-semibold">{group.displayName}</h2>
          <StatusLabel tone={group.ownership === "EXTERNAL" ? "info" : "neutral"}>{group.ownership}</StatusLabel>
          <StatusLabel tone={stateTone(group.state)}>{group.state}</StatusLabel>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          {group.source} · {group.providerName ?? "INSIDEER EYE"} · authority revision {group.authorityRevision}
        </p>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <Pane>
          <PaneHeader
            title="Members"
            detail={
              group.ownership === "EXTERNAL"
                ? "The external directory owns membership. Local add/remove controls are intentionally unavailable."
                : "Local membership writes require a qualified delegation policy and are unavailable in IAM-C."
            }
          />
          {group.members.length ? (
            <div className="grid">
              {group.members.map((member) => (
                <div
                  className="flex items-center justify-between border-b border-border/50 p-3 last:border-b-0"
                  key={member.userId}
                >
                  <span>
                    <strong className="block text-sm">{member.displayName}</strong>
                    <small className="text-muted-foreground">{member.userId}</small>
                  </span>
                  {member.principalId ? (
                    <Link
                      className="text-xs font-semibold text-primary"
                      href={`${base}/users/${encodeURIComponent(member.principalId)}`}
                    >
                      Authority
                    </Link>
                  ) : (
                    <StatusLabel tone="warning">Unlinked</StatusLabel>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <Empty>No member is recorded.</Empty>
          )}
        </Pane>
        <Pane>
          <PaneHeader
            title="Assigned roles"
            detail="Group membership is not a role; authority exists only through these scoped assignment paths."
          />
          {group.assignments.length ? (
            <AssignmentTable assignments={group.assignments} />
          ) : (
            <Empty>No role is assigned to this group.</Empty>
          )}
        </Pane>
      </div>
    </div>
  );
}

export function Roles({ snapshot, roleId }: { snapshot: IamAdminSnapshot; roleId?: string }) {
  if (roleId) return <RoleDetail role={snapshot.roles.find((item) => item.id === roleId)} />;
  return (
    <Pane className="mt-4">
      <PaneHeader
        title="Role catalog"
        detail="Built-ins are immutable. Compatibility roles are migration-only and cannot receive new assignments."
      />
      <Table<IamAdminRole>
        columns={[
          {
            key: "role",
            header: "Role",
            priority: "primary",
            cell: (role) => (
              <>
                <strong>{role.label}</strong>
                <code className="block text-xs text-muted-foreground">{role.key}</code>
              </>
            ),
          },
          {
            key: "class",
            header: "Class",
            cell: (role) =>
              role.compatibilityLegacyRole ? (
                <StatusLabel tone="warning">LEGACY COMPATIBILITY</StatusLabel>
              ) : (
                <StatusLabel tone={role.kind === "BUILT_IN" ? "info" : "neutral"}>{role.kind}</StatusLabel>
              ),
          },
          {
            key: "assignable",
            header: "Assignable",
            cell: (role) => (role.assignable && !role.compatibilityLegacyRole ? "Yes" : "No"),
          },
          { key: "permissions", header: "Permissions", cell: (role) => role.permissions.length },
          { key: "privileged", header: "Privileged", cell: (role) => role.privilegedPermissionCount },
          { key: "assignees", header: "Assignees", cell: (role) => role.assigneeCount },
          { key: "catalog", header: "Catalog", cell: (role) => role.catalogVersion },
          {
            key: "open",
            header: <span className="sr-only">Open</span>,
            cell: (role) => (
              <Link
                aria-label={`Open ${role.label}`}
                className="grid size-8 place-items-center hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70"
                href={`${base}/roles/${encodeURIComponent(role.id)}`}
              >
                <ArrowRight className="size-4" />
              </Link>
            ),
          },
        ]}
        empty="No canonical roles are present."
        getRowKey={(role) => role.id}
        label="Role catalog"
        rows={snapshot.roles}
      />
    </Pane>
  );
}

export function RoleDetail({ role }: { role?: IamAdminRole }) {
  if (!role) return <Missing label="role" />;
  const domains = [...new Set(role.permissions.map((permission) => permission.domain))].sort();
  return (
    <div className="mt-4 grid gap-4">
      <div>
        <Link className="inline-flex items-center gap-2 text-xs font-semibold text-primary" href={`${base}/roles`}>
          <ArrowLeft className="size-4" />
          Role catalog
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h2 className="text-xl font-semibold">{role.label}</h2>
          <StatusLabel tone={role.compatibilityLegacyRole ? "warning" : "info"}>
            {role.compatibilityLegacyRole ? "Migration compatibility" : role.kind}
          </StatusLabel>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          {role.key} · catalog {role.catalogVersion} · {role.assigneeCount} active assignments
        </p>
      </div>
      {role.compatibilityLegacyRole ? (
        <div className="flex gap-3 border border-warning/30 bg-warning/[.06] p-4">
          <AlertTriangle className="size-5 shrink-0 text-warning" />
          <div>
            <strong className="text-sm">Not assignable</strong>
            <p className="mt-1 text-xs text-muted-foreground">
              This role exists only to preserve legacy parity during migration.
            </p>
          </div>
        </div>
      ) : null}
      <Pane>
        <PaneHeader
          title="Permission composition"
          detail="Exact canonical permission IDs grouped by domain. Wildcards and role inheritance are unsupported."
        />
        <div className="grid gap-px bg-border/50 md:grid-cols-2 xl:grid-cols-3">
          {domains.map((domain) => (
            <article className="bg-background p-4" key={domain}>
              <h3 className="text-sm font-semibold">{domain}</h3>
              <ul className="mt-3 grid gap-3">
                {role.permissions
                  .filter((permission) => permission.domain === domain)
                  .map((permission) => (
                    <PermissionItem key={permission.id} permission={permission} />
                  ))}
              </ul>
            </article>
          ))}
        </div>
      </Pane>
    </div>
  );
}

export function PermissionItem({ permission }: { permission: IamAdminPermission }) {
  return (
    <li>
      <div className="flex items-start justify-between gap-2">
        <code className="text-xs">{permission.id}</code>
        {permission.privileged ? <StatusLabel tone="warning">Privileged</StatusLabel> : null}
      </div>
      <p className="mt-1 text-xs leading-5 text-muted-foreground">{permission.description}</p>
      <p className="mt-1 text-xs text-muted-foreground">
        Scope: {permission.allowedScopeTypes.join(", ")}
        {permission.policyRequired ? " · domain policy required" : ""}
        {permission.auditRequired ? " · audited" : ""}
      </p>
    </li>
  );
}
