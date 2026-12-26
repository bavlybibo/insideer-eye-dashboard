"use client";

import type { ReactNode } from "react";

import { formatCount } from "@/lib/format";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Laptop, MoreHorizontal, Server } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DataState } from "@/components/ui/data-state";
import { DataTable } from "@/components/ui/data-table";
import { AgentStatusIndicator, DeviceStatusBadge, PatchStatusBadge, RiskScoreBadge } from "@/features/devices/components/device-ui";
import { cn } from "@/lib/utils";
import type { DeviceInventoryItem } from "@/types/device";

export type DeviceSortKey = "hostname" | "user" | "department" | "riskScore" | "healthScore" | "lastSeenMinutes";
export type DeviceSortDirection = "asc" | "desc";

export function DeviceDirectoryTable({
  devices,
  total,
  page,
  totalPages,
  pageSize,
  selectedId,
  selectedIds,
  sort,
  onSort,
  onSelect,
  onSelectAll,
  onOpen,
  onPageChange,
  onPageSizeChange,
  onReset,
}: {
  devices: DeviceInventoryItem[];
  total: number;
  page: number;
  totalPages: number;
  pageSize: number;
  selectedId: string | null;
  selectedIds: Set<string>;
  sort: { key: DeviceSortKey; direction: DeviceSortDirection };
  onSort: (key: DeviceSortKey) => void;
  onSelect: (id: string) => void;
  onSelectAll: () => void;
  onOpen: (id: string) => void;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  onReset: () => void;
}) {
  const allVisibleSelected = devices.length > 0 && devices.every((device) => selectedIds.has(device.id));

  return (
    <div className="identity-directory-table device-directory-table">
      <div className="grid gap-3 p-3 lg:hidden" role="list" aria-label="Device directory cards">
        {devices.map((device) => {
          const Icon = device.type === "server" || device.type === "virtual" ? Server : Laptop;
          return (
            <article className={cn("data-table-mobile-card", selectedId === device.id && "ring-2 ring-primary/35")} key={`mobile-${device.id}`} role="listitem">
              <div className="flex items-start gap-3">
                <input aria-label={`Select ${device.hostname}`} checked={selectedIds.has(device.id)} className="mt-2 size-4 accent-primary" onChange={() => onSelect(device.id)} type="checkbox" />
                <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => onOpen(device.id)} type="button">
                  <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl border bg-secondary/60", device.riskLevel === "critical" ? "border-danger/30 text-danger" : device.riskLevel === "high" ? "border-warning/30 text-warning" : "border-border text-primary")}><Icon className="size-5" /></span>
                  <span className="min-w-0"><span className="block truncate text-sm font-semibold">{device.hostname}</span><span className="block truncate text-xs text-muted-foreground">{device.displayName} · {device.ipAddress}</span></span>
                </button>
                <RiskScoreBadge level={device.riskLevel} score={device.riskScore} />
              </div>
              <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                <DeviceMobileFact label="User" value={`${device.user} · ${device.userEmail}`} />
                <DeviceMobileFact label="Department" value={device.department} />
                <DeviceMobileFact label="Platform" value={`${device.os} · ${device.osVersion}`} />
                <DeviceMobileFact label="State"><div className="flex flex-wrap gap-2"><DeviceStatusBadge status={device.status} /><AgentStatusIndicator status={device.agentStatus} /></div></DeviceMobileFact>
                <DeviceMobileFact label="Health" value={`${device.healthScore}/100 · ${device.vulnerabilities} findings`} />
                <DeviceMobileFact label="Policy / patch"><p>{device.policy}</p><div className="mt-1"><PatchStatusBadge status={device.patchStatus} /></div></DeviceMobileFact>
                <DeviceMobileFact label="Last seen" value={`${device.lastSeen} · ${device.agentStatus === "connected" ? "Heartbeat healthy" : "Heartbeat requires review"}`} />
              </div>
              <div className="mt-4 flex justify-end border-t border-border/60 pt-3">
                <Button onClick={() => onOpen(device.id)} size="sm"><MoreHorizontal /> Open details</Button>
              </div>
            </article>
          );
        })}
      </div>
      <DataTable<DeviceInventoryItem>
        ariaLabel="Device directory"
        className="hidden lg:block"
        columns={[
          { key: "select", header: <input aria-label="Select visible devices" checked={allVisibleSelected} className="size-3.5 accent-primary" onChange={onSelectAll} type="checkbox" />, mobileLabel: "Select", className: "w-11", cell: (device) => <input aria-label={`Select ${device.hostname}`} checked={selectedIds.has(device.id)} className="size-3.5 accent-primary" onChange={(event) => { event.stopPropagation(); onSelect(device.id); }} type="checkbox" /> },
          {
            key: "device",
            header: <SortableHeader column="hostname" label="Device" onSort={onSort} sort={sort} />,
            mobileLabel: "Device",
            cell: (device) => {
              const Icon = device.type === "server" || device.type === "virtual" ? Server : Laptop;
              return (
                <button className="flex min-w-0 items-center gap-2.5 text-left" onClick={(event) => { event.stopPropagation(); onOpen(device.id); }} type="button">
                  <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg border bg-secondary/60", device.riskLevel === "critical" ? "border-danger/30 text-danger" : device.riskLevel === "high" ? "border-warning/30 text-warning" : "border-border text-primary")}>
                    <Icon className="size-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold">{device.hostname}</span>
                    <span className="mt-0.5 block max-w-48 truncate text-sm text-muted-foreground">{device.displayName} · {device.ipAddress}</span>
                  </span>
                </button>
              );
            },
          },
          { key: "user", header: <SortableHeader column="user" label="User" onSort={onSort} sort={sort} />, mobileLabel: "User", cell: (device) => <><p title={device.user} className="max-w-36 truncate text-sm font-medium">{/^[a-f0-9]{64}$/i.test(device.user) ? "Endpoint identity" : device.user}</p><p className="mt-0.5 max-w-36 truncate text-sm text-muted-foreground" title={device.userEmail}>{device.userEmail}</p></> },
          { key: "department", header: <SortableHeader column="department" label="Department" onSort={onSort} sort={sort} />, mobileLabel: "Department", cell: (device) => <span className="text-sm text-muted-foreground">{device.department}</span> },
          { key: "platform", header: "Platform", cell: (device) => <><p className="text-sm font-medium">{device.os}</p><p className="mt-0.5 max-w-40 truncate text-sm text-muted-foreground">{device.osVersion}</p></> },
          { key: "state", header: "State", cell: (device) => <><DeviceStatusBadge status={device.status} /><div className="mt-1.5"><AgentStatusIndicator status={device.agentStatus} /></div></> },
          { key: "risk", header: <SortableHeader center column="riskScore" label="Risk" onSort={onSort} sort={sort} />, mobileLabel: "Risk", className: "text-center", cell: (device) => <><RiskScoreBadge level={device.riskLevel} score={device.riskScore} /><p className="mt-1 text-sm text-muted-foreground">{device.vulnerabilities} findings</p></> },
          { key: "health", header: <SortableHeader center column="healthScore" label="Health" onSort={onSort} sort={sort} />, mobileLabel: "Health", className: "text-center", cell: (device) => <span className={cn("inline-grid size-9 place-items-center rounded-lg border text-sm font-semibold", device.healthScore < 65 ? "border-danger/25 bg-danger/5 text-danger" : device.healthScore < 80 ? "border-warning/25 bg-warning/5 text-warning" : "border-success/25 bg-success/5 text-success")}>{device.healthScore}</span> },
          { key: "policy", header: "Policy / patch", cell: (device) => <><p className="max-w-40 truncate text-sm font-medium">{device.policy}</p><div className="mt-1.5"><PatchStatusBadge status={device.patchStatus} /></div></> },
          { key: "lastSeen", header: <SortableHeader column="lastSeenMinutes" label="Last seen" onSort={onSort} sort={sort} />, mobileLabel: "Last seen", cell: (device) => <><p className="text-sm font-medium">{device.lastSeen}</p><p className="mt-0.5 text-sm text-muted-foreground">{device.agentStatus === "connected" ? "Heartbeat healthy" : "Heartbeat requires review"}</p></> },
          { key: "actions", header: <span className="sr-only">Actions</span>, mobileLabel: "Actions", className: "w-11", cell: (device) => <Button aria-label={`Preview ${device.hostname}`} onClick={(event) => { event.stopPropagation(); onOpen(device.id); }} size="icon-sm" variant="ghost"><MoreHorizontal /></Button> },
        ]}
        density="compact"
        desktopWrapperClassName="scrollbar-thin"
        getRowKey={(device) => device.id}
        hideMobile
        rowAriaSelected={(device) => selectedId === device.id}
        rowClassName={(device) => cn("identity-directory-row", selectedId === device.id && "identity-directory-row-active")}
        rows={devices}
        showFieldbar={false}
      />

      {devices.length === 0 ? (
        <DataState className="min-h-72" presentation="panel" state="observed-zero" title="0 devices match these filters" description="Reset filters or broaden the search query." action={<Button onClick={onReset} size="sm" variant="outline">Reset filters</Button>} />
      ) : null}

      <footer className="identity-table-footer">
        <p>Showing {devices.length ? (page - 1) * pageSize + 1 : 0}–{Math.min(page * pageSize, total)} of {formatCount(total)} visible devices</p>
        <div className="flex items-center gap-2"><span className="hidden text-sm text-muted-foreground sm:inline">Rows per page</span><select aria-label="Rows per page" className="h-8 rounded-lg ie-outline bg-background px-2 text-sm" onChange={(event) => onPageSizeChange(Number(event.target.value))} value={pageSize}><option value={12}>12</option><option value={25}>25</option><option value={50}>50</option></select><Button aria-label="Previous page" disabled={page <= 1} onClick={() => onPageChange(Math.max(1, page - 1))} size="icon-sm" variant="outline"><ChevronLeft /></Button><span className="min-w-14 text-center text-sm font-medium">{page} / {totalPages}</span><Button aria-label="Next page" disabled={page >= totalPages} onClick={() => onPageChange(Math.min(totalPages, page + 1))} size="icon-sm" variant="outline"><ChevronRight /></Button></div>
      </footer>
    </div>
  );
}

function SortableHeader({ label, column, sort, onSort, center = false }: { label: string; column: DeviceSortKey; sort: { key: DeviceSortKey; direction: DeviceSortDirection }; onSort: (key: DeviceSortKey) => void; center?: boolean }) {
  return <button aria-label={`Sort by ${label}`} className={cn("inline-flex items-center gap-1 hover:text-foreground", center && "justify-center")} onClick={() => onSort(column)} type="button">{label}{sort.key === column ? sort.direction === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" /> : null}</button>;
}

function DeviceMobileFact({ label, value, children }: { label: string; value?: string; children?: ReactNode }) {
  return <div className="min-w-0"><p className="text-xs font-medium text-muted-foreground">{label}</p><div className="mt-1 min-w-0 break-words text-sm">{children ?? value}</div></div>;
}
