"use client";

import {
  Activity,
  ArrowRight,
  Building2,
  ChevronLeft,
  ChevronRight,
  HardDrive,
  Search,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { ElasticWorkspace } from "@/components/layout/elastic-workspace";
import { StatusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataState } from "@/components/ui/data-state";
import { Input } from "@/components/ui/input";
import type { DirectoryUser } from "@/types/user-management";

const pageSize = 18;

function riskTone(score: number) {
  return score >= 75 ? ("danger" as const) : score >= 50 ? ("warning" as const) : ("success" as const);
}

function formatActivity(minutes: number) {
  if (minutes < 1) return "Now";
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 1440) return `${Math.round(minutes / 60)}h`;
  return `${Math.round(minutes / 1440)}d`;
}

export function TeamRosterWorkspace({
  users,
  observedAt,
}: {
  users: DirectoryUser[];
  observedAt: string;
}) {
  const departments = useMemo(
    () => [...new Set(users.map((user) => user.department).filter(Boolean))].sort(),
    [users],
  );
  const [query, setQuery] = useState("");
  const [department, setDepartment] = useState("all");
  const [selectedId, setSelectedId] = useState(users[0]?.id ?? "");
  const [page, setPage] = useState(1);
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return users.filter(
      (user) =>
        (department === "all" || user.department === department) &&
        (!needle ||
          [user.name, user.email, user.department, user.title, user.location]
            .join(" ")
            .toLowerCase()
            .includes(needle)),
    );
  }, [department, query, users]);
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const rows = filtered.slice((page - 1) * pageSize, page * pageSize);
  const selected = users.find((user) => user.id === selectedId) ?? rows[0] ?? users[0];
  const devices = users.reduce((sum, user) => sum + user.devices.length, 0);
  const active = users.filter((user) => user.status === "active").length;
  const risky = users.filter((user) => user.riskScore >= 50).length;

  useEffect(() => setPage(1), [department, query]);

  return (
    <>
      <header className="soc-compact-header">
        <div>
          <p className="soc-compact-eyebrow">Administration · Endpoint-observed people</p>
          <div className="flex flex-wrap items-center gap-3">
            <h1>Team</h1>
            <StatusLabel tone="success">Native Agent attribution</StatusLabel>
          </div>
          <p>
            Dense operational identity with current endpoint context. Authoritative roles and access remain in Identity
            &amp; Access.
          </p>
        </div>
        <div className="soc-header-kpis">
          <span><b>{users.length}</b> people</span>
          <span><b>{active}</b> active</span>
          <span><b>{devices}</b> devices</span>
          <span><b>{risky}</b> elevated risk</span>
        </div>
      </header>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-y border-border/65 py-2 text-xs text-muted-foreground">
        <span>Observed {new Date(observedAt).toLocaleString()}</span>
        <span>Endpoint attribution only · IAM remains authoritative</span>
      </div>

      <ElasticWorkspace
        ariaLabel="Endpoint-observed team roster and selected person detail"
        className="team-roster-workspace"
        variant="table-detail"
      >
        <section className="min-w-0">
          <div className="team-roster-toolbar">
            <div className="relative min-w-0">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                aria-label="Search endpoint-observed people"
                className="pl-9"
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search person, department, title, location..."
                value={query}
              />
            </div>
            <label className="sr-only" htmlFor="team-department-filter">Department</label>
            <select
              className="h-10 min-w-0 rounded-md border border-border bg-background px-3 text-sm"
              id="team-department-filter"
              onChange={(event) => setDepartment(event.target.value)}
              value={department}
            >
              <option value="all">All departments</option>
              {departments.map((item) => <option key={item}>{item}</option>)}
            </select>
          </div>

          <div className="team-roster-scroll" role="listbox" aria-label="Endpoint-observed people">
            {rows.map((user) => (
              <button
                aria-selected={user.id === selected?.id}
                className="team-roster-row"
                key={user.id}
                onClick={() => setSelectedId(user.id)}
                role="option"
                type="button"
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <span className="grid size-8 shrink-0 place-items-center border border-primary/20 bg-primary/8 text-xs font-bold text-primary">
                    {user.initials}
                  </span>
                  <span className="min-w-0">
                    <strong className="block truncate text-xs">{user.name}</strong>
                    <small className="block truncate text-muted-foreground">{user.email}</small>
                  </span>
                </span>
                <span className="min-w-0">
                  <strong className="block truncate text-xs">{user.department}</strong>
                  <small className="block truncate text-muted-foreground">{user.title || user.roleLabel}</small>
                </span>
                <StatusLabel tone={riskTone(user.riskScore)}>{user.riskScore} risk</StatusLabel>
                <span className="text-xs text-muted-foreground">{user.devices.length} device{user.devices.length === 1 ? "" : "s"}</span>
                <span className="text-xs text-muted-foreground">{formatActivity(user.lastActivityMinutes)}</span>
              </button>
            ))}
            {!rows.length ? (
              <DataState
                className="m-4"
                compact
                state="observed-zero"
                title="No people match this view"
                description="Change the search or department filter."
              />
            ) : null}
          </div>

          <footer className="team-roster-pagination">
            <span>{filtered.length} people · page {page} of {pages}</span>
            <div className="flex gap-1">
              <Button aria-label="Previous roster page" disabled={page === 1} onClick={() => setPage((value) => value - 1)} size="icon-sm" variant="ghost"><ChevronLeft /></Button>
              <Button aria-label="Next roster page" disabled={page === pages} onClick={() => setPage((value) => value + 1)} size="icon-sm" variant="ghost"><ChevronRight /></Button>
            </div>
          </footer>
        </section>

        <aside className="team-roster-detail p-4 sm:p-5" aria-label="Selected person detail">
          {selected ? (
            <div className="space-y-5">
              <header>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="soc-compact-eyebrow">Selected person</p>
                    <h2 className="mt-1 truncate text-lg font-semibold">{selected.name}</h2>
                    <p className="truncate text-xs text-muted-foreground">{selected.email}</p>
                  </div>
                  <StatusLabel tone={riskTone(selected.riskScore)}>{selected.riskLevel}</StatusLabel>
                </div>
              </header>

              <dl className="grid grid-cols-2 gap-px border border-border bg-border text-xs">
                {[
                  ["Department", selected.department],
                  ["Title", selected.title || selected.roleLabel],
                  ["Location", selected.location || "Unavailable"],
                  ["Freshness", formatActivity(selected.lastActivityMinutes)],
                ].map(([label, value]) => (
                  <div className="bg-card p-3" key={label}>
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="mt-1 font-semibold">{value}</dd>
                  </div>
                ))}
              </dl>

              <section>
                <h3 className="flex items-center gap-2 text-xs font-semibold"><Activity className="size-3.5 text-primary" /> Current endpoint context</h3>
                <div className="mt-2 divide-y divide-border border-y border-border text-xs">
                  <p className="flex justify-between gap-3 py-2"><span className="text-muted-foreground">Foreground</span><strong className="truncate">{selected.endpointActivity?.foregroundApplication?.processName ?? "Not observed"}</strong></p>
                  <p className="flex justify-between gap-3 py-2"><span className="text-muted-foreground">Active processes</span><strong>{selected.endpointActivity?.counts.activeProcesses ?? 0}</strong></p>
                  <p className="flex justify-between gap-3 py-2"><span className="text-muted-foreground">Alerts</span><strong>{selected.endpointActivity?.counts.alerts ?? 0}</strong></p>
                  <p className="flex justify-between gap-3 py-2"><span className="text-muted-foreground">USB connected</span><strong>{selected.endpointActivity?.counts.connectedUsbDevices ?? 0}</strong></p>
                </div>
              </section>

              <section>
                <h3 className="flex items-center gap-2 text-xs font-semibold"><HardDrive className="size-3.5 text-primary" /> Assigned endpoints</h3>
                <div className="mt-2 divide-y divide-border border-y border-border">
                  {selected.devices.slice(0, 6).map((device) => (
                    <div className="flex items-center justify-between gap-3 py-2 text-xs" key={device.id}>
                      <span className="min-w-0"><strong className="block truncate">{device.hostname}</strong><small className="text-muted-foreground">{device.os}</small></span>
                      <StatusLabel tone={device.status === "healthy" ? "success" : device.status === "offline" ? "danger" : "warning"}>{device.status}</StatusLabel>
                    </div>
                  ))}
                  {!selected.devices.length ? <p className="py-3 text-xs text-muted-foreground">No assigned endpoint is represented.</p> : null}
                </div>
              </section>

              <nav className="grid gap-2" aria-label="Selected person pivots">
                <Link className="flex items-center justify-between border border-border px-3 py-2 text-xs font-semibold text-primary hover:bg-accent" href={`/users/${encodeURIComponent(selected.id)}?origin=${encodeURIComponent("/team")}`}><span className="flex items-center gap-2"><UserRound className="size-3.5" /> Open User 360</span><ArrowRight className="size-3.5" /></Link>
                {selected.devices[0]?.agentId ? <Link className="flex items-center justify-between border border-border px-3 py-2 text-xs font-semibold text-primary hover:bg-accent" href={`/endpoint-control?agent=${encodeURIComponent(selected.devices[0].agentId)}&tab=overview&origin=${encodeURIComponent("/team")}`}><span className="flex items-center gap-2"><HardDrive className="size-3.5" /> Endpoint Control</span><ArrowRight className="size-3.5" /></Link> : null}
                <Link className="flex items-center justify-between border border-border px-3 py-2 text-xs font-semibold text-primary hover:bg-accent" href={`/support?user=${encodeURIComponent(selected.id)}`}><span className="flex items-center gap-2"><ShieldCheck className="size-3.5" /> Support context</span><ArrowRight className="size-3.5" /></Link>
              </nav>

              <p className="flex gap-2 border-t border-border pt-3 text-xs leading-5 text-muted-foreground"><Building2 className="mt-0.5 size-3.5 shrink-0" /> Team shows endpoint-observed people. Account authority, MFA, role assignment, and access policy remain in Identity &amp; Access.</p>
            </div>
          ) : null}
        </aside>
      </ElasticWorkspace>
    </>
  );
}
