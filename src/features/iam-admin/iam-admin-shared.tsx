"use client";

import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bot,
  Building2,
  Clock3,
  Fingerprint,
  KeyRound,
  Layers3,
  MonitorSmartphone,
  ShieldCheck,
  Users,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { DataState } from "@/components/ui/data-state";
import type { IamAdminAssignment, IamAdminSnapshot } from "@/types/iam-admin";

export const base = "/admin/identity-access";
const tabs = [
  ["Overview", "", KeyRound],
  ["Users", "users", Users],
  ["Groups", "groups", Layers3],
  ["Roles", "roles", ShieldCheck],
  ["Assignments", "assignments", Fingerprint],
  ["Sessions", "sessions", MonitorSmartphone],
  ["Identity Providers", "identity-providers", Building2],
  ["Service Accounts", "service-accounts", Bot],
  ["Authority Audit", "audit", Clock3],
] as const;

export function when(value?: string) {
  return value ? new Date(value).toLocaleString() : "Not observed";
}

export function stateTone(value: string) {
  if (["ACTIVE", "CURRENT", "QUALIFIED", "ALLOW", "success", "active"].includes(value)) return "success" as const;
  if (["SUSPENDED", "STALE", "SCHEDULED", "pending"].includes(value)) return "warning" as const;
  if (["REVOKED", "DISABLED", "TOMBSTONED", "EXPIRED", "DENY", "failure", "disabled"].includes(value))
    return "danger" as const;
  return "neutral" as const;
}

export function scopeLabel(value: Pick<IamAdminAssignment, "scopeType" | "organizationId" | "environmentId">) {
  if (value.scopeType === "TENANT") return "Tenant";
  if (value.scopeType === "ORGANIZATION") return value.organizationId ?? "Organization";
  return `${value.organizationId ?? "Organization"} / ${value.environmentId ?? "Environment"}`;
}

export function Pane({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`min-w-0 border border-border/70 bg-card/55 ${className}`}>{children}</section>;
}

export function PaneHeader({ title, detail, action }: { title: string; detail?: string; action?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border/60 px-4 py-3">
      <div>
        <h2 className="text-sm font-semibold">{title}</h2>
        {detail ? <p className="mt-1 text-xs leading-5 text-muted-foreground">{detail}</p> : null}
      </div>
      {action}
    </header>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="px-4 py-8 text-center text-sm text-muted-foreground">{children}</p>;
}

export function Table<T>({
  columns,
  empty,
  getRowKey,
  label,
  rows,
}: {
  columns: DataTableColumn<T>[];
  empty: string;
  getRowKey: (row: T) => string;
  label: string;
  rows: T[];
}) {
  return (
    <DataTable
      ariaLabel={label}
      columns={columns}
      density="dense"
      emptyState={<DataState compact state="observed-zero" title={empty} />}
      getRowKey={getRowKey}
      mobileClassName="p-3"
      rows={rows}
      showFieldbar={false}
    />
  );
}

export function ModeHeader({ snapshot }: { snapshot: IamAdminSnapshot }) {
  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border/70 pb-4">
        <div>
          <p className="text-xs font-semibold text-primary">Administration / Authority control plane</p>
          <h1 className="mt-1 text-2xl font-semibold">Identity &amp; Access</h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
            Inspect authoritative identities, exact scope, effective access, session freshness and the provenance of
            every grant.
          </p>
        </div>
        <p className="text-xs text-muted-foreground">Observed {when(snapshot.observedAt)}</p>
      </header>
      <section
        aria-label="Authorization mode"
        className="mt-4 grid border border-border/70 bg-card/45 md:grid-cols-[12rem_13rem_12rem_minmax(0,1fr)]"
      >
        <div className="border-b border-border/60 p-3 md:border-b-0 md:border-r">
          <span className="block text-xs text-muted-foreground">Authorization mode</span>
          <strong className="mt-1 block text-sm">{snapshot.mode.mode}</strong>
        </div>
        <div className="border-b border-border/60 p-3 md:border-b-0 md:border-r">
          <span className="block text-xs text-muted-foreground">Compatibility veto</span>
          <strong className="mt-1 block text-sm">{snapshot.mode.compatibilityVeto}</strong>
        </div>
        <div className="border-b border-border/60 p-3 md:border-b-0 md:border-r">
          <span className="block text-xs text-muted-foreground">Target model</span>
          <strong className="mt-1 block text-sm">{snapshot.mode.targetModel}</strong>
        </div>
        <div className="p-3">
          <span className="block text-xs text-muted-foreground">Enforcement truth</span>
          <p className="mt-1 text-sm">{snapshot.mode.statement}</p>
        </div>
      </section>
    </>
  );
}

export function AdminNav({ active }: { active: string }) {
  return (
    <nav aria-label="Identity and Access" className="mt-4 overflow-x-auto border-y border-border/60">
      <div className="flex min-w-max">
        {tabs.map(([label, slug, Icon]) => {
          const current = (active || "") === slug;
          return (
            <Link
              aria-current={current ? "page" : undefined}
              className={`inline-flex h-11 items-center gap-2 border-b-2 px-3 text-xs font-semibold ${current ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
              href={slug ? `${base}/${slug}` : base}
              key={slug || "overview"}
            >
              <Icon className="size-4" />
              {label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

export function Overview({ snapshot }: { snapshot: IamAdminSnapshot }) {
  const metrics = [
    ["Authoritative users", snapshot.summary.authoritativeUsers, "IAM principals, excluding break glass"],
    [
      "Suspended memberships",
      snapshot.summary.suspendedMemberships,
      "Authority is inactive regardless of identity state",
    ],
    [
      "Privileged assignments",
      snapshot.summary.privilegedAssignments,
      "Active grants containing privileged permissions",
    ],
    [
      "Expiring within 30 days",
      snapshot.summary.assignmentsExpiringWithin30Days,
      "Assignments requiring near-term review",
    ],
    [
      "Multiple effective roles",
      snapshot.summary.usersWithMultipleRoles,
      "Users with more than one effective role path",
    ],
    [
      "External identities",
      snapshot.summary.externallyManagedIdentities,
      "Profile or identity lifecycle owned by a provider",
    ],
    ["Stale sessions", snapshot.summary.staleSessions, "Bound authority revision no longer current"],
    ["External groups", snapshot.summary.externallyOwnedGroups, "Membership is read only in INSIDEER EYE"],
  ] as const;
  return (
    <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <Pane>
        <PaneHeader
          title="Administrative questions"
          detail="Counts are derived from the authoritative target model and current session bindings, not endpoint observations."
        />
        <div className="grid sm:grid-cols-2 xl:grid-cols-4">
          {metrics.map(([label, value, detail]) => (
            <div className="min-h-32 border-b border-r border-border/50 p-4" key={label}>
              <span className="text-xs text-muted-foreground">{label}</span>
              <strong className="mt-2 block text-2xl">{value}</strong>
              <p className="mt-2 text-xs leading-5 text-muted-foreground">{detail}</p>
            </div>
          ))}
        </div>
      </Pane>
      <div className="grid content-start gap-4">
        <Pane>
          <PaneHeader title="Authority boundaries" />
          <dl className="grid gap-3 p-4 text-xs">
            <div>
              <dt className="text-muted-foreground">Break-glass principals</dt>
              <dd className="mt-1 font-semibold">{snapshot.summary.breakGlassPrincipals} isolated</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Privileged assignment writes</dt>
              <dd className="mt-1 font-semibold">{snapshot.delegation.privilegedAssignmentWrites}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Custom role writes</dt>
              <dd className="mt-1 font-semibold">{snapshot.delegation.customRoleWrites}</dd>
            </div>
          </dl>
          <p className="border-t border-border/60 p-4 text-xs leading-5 text-muted-foreground">
            {snapshot.delegation.reason}
          </p>
        </Pane>
        <Pane>
          <PaneHeader title="Operational pivots" />
          <div className="grid p-2 text-sm">
            <Link className="flex items-center justify-between p-2 hover:bg-accent" href="/team">
              <span>Team / observed people</span>
              <ArrowRight className="size-4" />
            </Link>
            <Link className="flex items-center justify-between p-2 hover:bg-accent" href="/users">
              <span>User 360 / endpoint context</span>
              <ArrowRight className="size-4" />
            </Link>
            <Link className="flex items-center justify-between p-2 hover:bg-accent" href="/enterprise-platform">
              <span>Enterprise platform posture</span>
              <ArrowRight className="size-4" />
            </Link>
          </div>
        </Pane>
      </div>
    </div>
  );
}

export function Missing({ label }: { label: string }) {
  return (
    <div className="mt-4 border border-warning/30 p-8 text-center">
      <AlertTriangle className="mx-auto size-6 text-warning" />
      <h2 className="mt-3 text-base font-semibold">The {label} is unavailable</h2>
      <p className="mt-2 text-sm text-muted-foreground">
        It is outside the current scope, has been retired, or the identifier is invalid.
      </p>
      <Link className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-primary" href={base}>
        <ArrowLeft className="size-4" />
        Return to Identity &amp; Access
      </Link>
    </div>
  );
}
