"use client";

import { ArrowLeft, ArrowRight } from "lucide-react";
import Link from "next/link";

import { StatusLabel } from "@/components/ui/badge";
import type { IamAdminAssignment, IamAdminSnapshot } from "@/types/iam-admin";
import { AuditList } from "./iam-admin-audit";
import { base, Empty, Missing, Pane, PaneHeader, scopeLabel, stateTone, Table, when } from "./iam-admin-shared";

export function UserDetail({ snapshot, principalId }: { snapshot: IamAdminSnapshot; principalId: string }) {
  const principal = [...snapshot.principals, ...snapshot.breakGlassPrincipals].find((item) => item.id === principalId);
  if (!principal) return <Missing label="principal" />;
  const sessions = snapshot.sessions.filter(
    (session) => session.principalId === principal.id || session.userId === principal.compatibilityUserId,
  );
  const audit = snapshot.audit
    .filter(
      (event) =>
        event.actor === principal.id ||
        event.target === principal.id ||
        event.actor === principal.compatibilityUserId ||
        event.target === principal.compatibilityUserId,
    )
    .slice(0, 30);
  const domains = [...new Set(principal.effectivePermissions.map((permission) => permission.domain))].sort();
  return (
    <div className="mt-4 grid gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link className="inline-flex items-center gap-2 text-xs font-semibold text-primary" href={`${base}/users`}>
            <ArrowLeft className="size-4" />
            Authoritative users
          </Link>
          <h2 className="mt-2 text-xl font-semibold">{principal.displayName}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {principal.id} · authority revision {principal.membership?.authorityRevision ?? principal.authorityRevision}
          </p>
        </div>
        <div className="flex gap-2">
          <StatusLabel tone={stateTone(principal.state)}>Principal {principal.state}</StatusLabel>
          <StatusLabel tone={stateTone(principal.membership?.state ?? "UNBOUND")}>
            Membership {principal.membership?.state ?? "UNBOUND"}
          </StatusLabel>
        </div>
      </div>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(20rem,.7fr)]">
        <div className="grid content-start gap-4">
          <Pane>
            <PaneHeader
              title="Identities and provenance"
              detail="Provider, issuer and subject form the authority key. Externally owned profile fields are read only."
            />
            {!principal.identities.length ? (
              <Empty>No target identity is linked.</Empty>
            ) : (
              <div className="grid gap-px bg-border/50 sm:grid-cols-2">
                {principal.identities.map((identity) => (
                  <article className="bg-background p-4" key={identity.id}>
                    <div className="flex justify-between gap-3">
                      <strong>{identity.providerName}</strong>
                      <StatusLabel tone={stateTone(identity.state)}>{identity.state}</StatusLabel>
                    </div>
                    <dl className="mt-3 grid gap-2 text-xs">
                      <div>
                        <dt className="text-muted-foreground">Authority key</dt>
                        <dd className="mt-1 break-all">
                          {identity.issuer ?? "Local"} / {identity.subject ?? identity.externalId ?? "Bound locally"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Ownership</dt>
                        <dd className="mt-1">
                          {identity.ownership} · {identity.kind}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Profile email</dt>
                        <dd className="mt-1">
                          {identity.profileEmail ?? principal.email ?? "Not supplied"}{" "}
                          {identity.ownership === "EXTERNAL" ? "(provider managed)" : ""}
                        </dd>
                      </div>
                    </dl>
                  </article>
                ))}
              </div>
            )}
          </Pane>
          <Pane>
            <PaneHeader
              title="Membership and scope"
              detail="Exact membership scopes only; no access is inferred from names."
            />
            <div className="grid gap-px bg-border/50 md:grid-cols-2">
              {principal.scopes.map((item) => (
                <div className="bg-background p-4" key={item.id}>
                  <span className="text-xs text-muted-foreground">{item.type}</span>
                  <strong className="mt-1 block text-sm">{item.organizationId}</strong>
                  <span className="text-xs text-muted-foreground">
                    {item.environmentId ?? "All current organization environments"}
                  </span>
                </div>
              ))}
              {!principal.scopes.length ? (
                <div className="bg-background">
                  <Empty>No active membership scope is recorded.</Empty>
                </div>
              ) : null}
            </div>
          </Pane>
          <Pane>
            <PaneHeader title="Role assignments" detail="Direct and group-derived authority remain visibly distinct." />
            {!principal.assignments.length ? (
              <Empty>No role assignment path is recorded.</Empty>
            ) : (
              <AssignmentTable assignments={principal.assignments} />
            )}
          </Pane>
          <Pane>
            <PaneHeader
              title="Effective Access"
              detail="Backend-computed role paths explain why this principal has each exact permission in the current scope."
            />
            {!principal.effectivePermissions.length ? (
              <Empty>No effective permission is present in the current scope.</Empty>
            ) : (
              <div className="grid gap-px bg-border/50 md:grid-cols-2">
                {domains.map((domain) => (
                  <article className="bg-background p-4" key={domain}>
                    <h3 className="text-sm font-semibold">{domain}</h3>
                    <ul className="mt-3 grid gap-2">
                      {principal.effectivePermissions
                        .filter((permission) => permission.domain === domain)
                        .map((permission) => (
                          <li className="text-xs" key={permission.id}>
                            <div className="flex items-start justify-between gap-3">
                              <code>{permission.id}</code>
                              {permission.privileged ? <StatusLabel tone="warning">Privileged</StatusLabel> : null}
                            </div>
                            <p className="mt-1 leading-5 text-muted-foreground">{permission.description}</p>
                            <p className="mt-1 text-muted-foreground">
                              Via{" "}
                              {principal.effectiveRoles
                                .filter((path) =>
                                  snapshot.roles
                                    .find((role) => role.id === path.id)
                                    ?.permissions.some((item) => item.id === permission.id),
                                )
                                .map(
                                  (path) =>
                                    `${path.label}${path.source === "GROUP" ? ` through ${path.sourceLabel}` : " directly"}`,
                                )
                                .join("; ")}
                              . Domain policy may still apply.
                            </p>
                          </li>
                        ))}
                    </ul>
                  </article>
                ))}
              </div>
            )}
          </Pane>
        </div>
        <div className="grid content-start gap-4">
          <Pane>
            <PaneHeader title="Authority summary" />
            <dl className="grid gap-3 p-4 text-xs">
              <div>
                <dt className="text-muted-foreground">Effective roles</dt>
                <dd className="mt-1 font-semibold">{principal.effectiveRoles.length}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Effective permissions</dt>
                <dd className="mt-1 font-semibold">{principal.effectivePermissions.length}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Privileged</dt>
                <dd className="mt-1 font-semibold">{principal.privileged ? "Yes" : "No"}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Last authentication</dt>
                <dd className="mt-1 font-semibold">{when(principal.lastAuthenticationAt)}</dd>
              </div>
            </dl>
            {principal.compatibilityUserId ? (
              <Link
                className="flex items-center justify-between border-t border-border/60 p-4 text-xs font-semibold text-primary hover:bg-accent"
                href={`/users/${encodeURIComponent(principal.compatibilityUserId)}`}
              >
                Operational Identity / User 360
                <ArrowRight className="size-4" />
              </Link>
            ) : null}
          </Pane>
          <Pane>
            <PaneHeader title="Sessions" detail="Expiry alone does not make a stale authority binding current." />
            {sessions.length ? (
              <div className="grid">
                {sessions.slice(0, 12).map((session) => (
                  <div className="border-b border-border/50 p-3 last:border-b-0" key={session.id}>
                    <div className="flex justify-between gap-3">
                      <span className="text-xs font-semibold">{session.authenticationMethod}</span>
                      <StatusLabel tone={stateTone(session.state)}>{session.state}</StatusLabel>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">Last seen {when(session.lastSeenAt)}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Revision {session.boundAuthorityRevision ?? "legacy"} / current{" "}
                      {session.currentAuthorityRevision ?? "unbound"}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <Empty>No retained session is linked.</Empty>
            )}
          </Pane>
          <Pane>
            <PaneHeader title="Authority history" />
            {audit.length ? <AuditList events={audit} /> : <Empty>No authority event references this principal.</Empty>}
          </Pane>
        </div>
      </div>
    </div>
  );
}

export function AssignmentTable({ assignments }: { assignments: IamAdminAssignment[] }) {
  return (
    <Table<IamAdminAssignment>
      columns={[
        {
          key: "subject",
          header: "Subject",
          priority: "primary",
          cell: (assignment) => (
            <>
              <strong>{assignment.subjectLabel}</strong>
              <span className="block text-xs text-muted-foreground">{assignment.subjectType}</span>
            </>
          ),
        },
        {
          key: "role",
          header: "Role",
          cell: (assignment) => (
            <>
              <strong>{assignment.roleLabel}</strong>
              {assignment.compatibilityLegacyRole ? (
                <span className="block text-xs text-warning">Migration compatibility · not assignable</span>
              ) : null}
            </>
          ),
        },
        {
          key: "source",
          header: "Source",
          cell: (assignment) => (
            <StatusLabel tone={assignment.subjectType === "GROUP" ? "info" : "neutral"}>
              {assignment.subjectType === "GROUP" ? "Group derived" : "Direct"}
            </StatusLabel>
          ),
        },
        { key: "scope", header: "Scope", cell: scopeLabel },
        {
          key: "window",
          header: "Effective window",
          cell: (assignment) => (
            <>
              <StatusLabel tone={stateTone(assignment.state)}>{assignment.state}</StatusLabel>
              <span className="mt-1 block text-xs text-muted-foreground">
                {when(assignment.startsAt)}
                {assignment.expiresAt ? ` to ${when(assignment.expiresAt)}` : " · no expiry"}
              </span>
            </>
          ),
        },
        {
          key: "reason",
          header: "Reason / grantor",
          cell: (assignment) => (
            <>
              <span className="block max-w-xs">{assignment.reason}</span>
              <span className="text-xs text-muted-foreground">{assignment.createdByLabel ?? "Migration/system"}</span>
            </>
          ),
        },
        { key: "version", header: "Version", cell: (assignment) => assignment.version },
      ]}
      empty="No role assignment is recorded."
      getRowKey={(assignment) => assignment.id}
      label="Role assignments"
      rows={assignments}
    />
  );
}
