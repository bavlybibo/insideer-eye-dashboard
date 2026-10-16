"use client";

import { ArrowRight, Search } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { StatusLabel } from "@/components/ui/badge";
import type { IamAdminPrincipal, IamAdminSnapshot } from "@/types/iam-admin";
import { base, Empty, Pane, PaneHeader, stateTone, Table, when } from "./iam-admin-shared";

export function UsersDirectory({ snapshot }: { snapshot: IamAdminSnapshot }) {
  const [query, setQuery] = useState("");
  const rows = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return snapshot.principals;
    return snapshot.principals.filter((principal) =>
      `${principal.displayName} ${principal.email ?? ""} ${principal.userName ?? ""} ${principal.identities.map((identity) => identity.providerName).join(" ")}`
        .toLowerCase()
        .includes(term),
    );
  }, [query, snapshot.principals]);
  return (
    <div className="mt-4 grid gap-4">
      <Pane>
        <PaneHeader
          title="Authoritative user directory"
          detail="Identity state and membership state remain separate. Email is profile data, never the authority key."
          action={
            <label className="relative block">
              <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-muted-foreground" />
              <span className="sr-only">Search authoritative users</span>
              <input
                className="h-9 w-64 border border-border bg-background pl-9 pr-3 text-sm outline-none focus:border-primary"
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search identity or provider"
                value={query}
              />
            </label>
          }
        />
        <Table<IamAdminPrincipal>
          columns={[
            {
              key: "identity",
              header: "Identity",
              priority: "primary",
              cell: (principal) => (
                <>
                  <strong className="block">{principal.displayName}</strong>
                  <span className="text-xs text-muted-foreground">{principal.email ?? principal.id}</span>
                </>
              ),
            },
            {
              key: "principal",
              header: "Principal",
              cell: (principal) => <StatusLabel tone={stateTone(principal.state)}>{principal.state}</StatusLabel>,
            },
            {
              key: "membership",
              header: "Membership",
              cell: (principal) => (
                <StatusLabel tone={stateTone(principal.membership?.state ?? "UNBOUND")}>
                  {principal.membership?.state ?? "UNBOUND"}
                </StatusLabel>
              ),
            },
            {
              key: "provenance",
              header: "Provenance",
              cell: (principal) => (
                <>
                  <span className="block text-xs font-semibold">
                    {principal.identities[0]?.providerName ?? principal.profileSource ?? "Unlinked"}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {principal.identities[0]?.ownership ?? "No target identity"}
                  </span>
                </>
              ),
            },
            {
              key: "scope",
              header: "Scope",
              cell: (principal) => (
                <>
                  {principal.scopes.length}
                  <span className="block text-xs text-muted-foreground">membership scopes</span>
                </>
              ),
            },
            {
              key: "roles",
              header: "Effective roles",
              cell: (principal) => (
                <>
                  {principal.effectiveRoles.length}
                  <span className="block text-xs text-muted-foreground">
                    {principal.privileged ? "Privileged authority" : "Standard authority"}
                  </span>
                </>
              ),
            },
            {
              key: "sessions",
              header: "Sessions",
              cell: (principal) => (
                <>
                  {principal.activeSessionCount}
                  <span className="block text-xs text-muted-foreground">{principal.staleSessionCount} stale</span>
                </>
              ),
            },
            {
              key: "revision",
              header: "Revision",
              cell: (principal) => principal.membership?.authorityRevision ?? principal.authorityRevision,
            },
            {
              key: "open",
              header: <span className="sr-only">Open</span>,
              cell: (principal) => (
                <Link
                  aria-label={`Open authoritative access for ${principal.displayName}`}
                  className="grid size-8 place-items-center hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70"
                  href={`${base}/users/${encodeURIComponent(principal.id)}`}
                >
                  <ArrowRight className="size-4" />
                </Link>
              ),
            },
          ]}
          empty="No authoritative users match this filter."
          getRowKey={(principal) => principal.id}
          label="Authoritative users"
          rows={rows}
        />
      </Pane>
      <Pane>
        <PaneHeader
          title="Break-glass identities"
          detail="Emergency identities are isolated from the employee directory and normal group authority."
        />
        {!snapshot.breakGlassPrincipals.length ? (
          <Empty>No break-glass principal is present in this tenant.</Empty>
        ) : (
          <div className="grid gap-px bg-border/50 md:grid-cols-2">
            {snapshot.breakGlassPrincipals.map((principal) => (
              <article className="bg-background p-4" key={principal.id}>
                <div className="flex items-center justify-between">
                  <strong>{principal.displayName}</strong>
                  <StatusLabel tone={stateTone(principal.state)}>{principal.state}</StatusLabel>
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  Last authentication: {when(principal.lastAuthenticationAt)}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Sessions: {principal.activeSessionCount} current / {principal.staleSessionCount} stale
                </p>
              </article>
            ))}
          </div>
        )}
      </Pane>
    </div>
  );
}
