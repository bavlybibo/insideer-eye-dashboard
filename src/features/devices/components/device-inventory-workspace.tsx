"use client";

import {

  Download,
  Filter,
  HardDrive,
  Plus,
  RefreshCcw,
  RotateCcw,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { FleetTopology } from "@/components/experience/operational-intelligence-visuals";
import { PageContainer } from "@/components/layout/page-container";
import { SavedViewBar } from "@/components/shared/saved-view-bar";
import { WorkspaceModeSwitcher } from "@/components/shared/workspace-mode-switcher";
import { Button } from "@/components/ui/button";
import { DataState } from "@/components/ui/data-state";
import { Drawer } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { DeviceActionDialog } from "@/features/devices/components/device-action-dialog";
import { DeviceDetailPanel } from "@/features/devices/components/device-detail-panel";
import { DeviceFilterSelect, FleetMatrix } from "@/features/devices/components/device-inventory-controls";
import { DeviceDirectoryTable } from "@/features/devices/components/device-directory-table";
import {
  recommendedDeviceViews,
  needsDeviceReview,
  useDeviceInventoryController,
} from "@/features/devices/components/device-inventory-controller";
import { cn } from "@/lib/utils";
import type { DeviceFilters, DeviceInventoryData } from "@/types/device";

export function DeviceInventoryWorkspace({
  data,
  canManage,
  canIsolate,
}: {
  data: DeviceInventoryData;
  canManage: boolean;
  canIsolate: boolean;
}) {
  const {
    action,
    actionTargets,
    currentPage,
    detailsOpen,
    exportCurrentView,
    filteredDevices,
    filters,
    notice,
    notify,
    openDeviceDetails,
    pageDevices,
    pageSize,
    patchCurrent,
    previewDevice,
    previewId,
    resetView,
    riskDistribution,
    selectedIds,
    setAction,
    setDetailsOpen,
    setPage,
    setPreviewId,
    setSelectedIds,
    setShowFilters,
    setTab,
    setVisualScope,
    setWorkspaceField,
    setWorkspaceView,
    setFilter,
    showFilters,
    sort,
    tab,
    togglePageSelection,
    toggleSelected,
    toggleSort,
    totalPages,
    visualScope,
    workspaceView,
  } = useDeviceInventoryController(data);

  const needsAttention = data.devices.filter(needsDeviceReview).length;
  const router = useRouter();
  const [refreshing, refresh] = useTransition();
  const inventoryUnavailable =
    data.availability?.state === "not-collected" ||
    data.availability?.state === "not-configured" ||
    data.availability?.state === "provider-unavailable" ||
    data.availability?.state === "permission-denied" ||
    data.availability?.state === "error";
  const sourceLabel = data.devices.length
    ? "Provider observed"
    : data.availability?.state === "observed-zero"
      ? "0 observed"
      : data.availability?.state === "no-data-window"
        ? "No data in window"
        : data.availability?.state === "not-configured"
          ? "Not configured"
          : data.availability?.state === "provider-unavailable"
            ? "Provider unavailable"
            : data.availability?.state === "permission-denied"
              ? "Permission denied"
              : data.availability?.state === "error"
                ? "Provider error"
                : "Not collected";

  return (
    <PageContainer className="devices-enterprise-page v25-devices-page pb-16">
      <div className={cn("entity-page-layout", previewDevice && "entity-page-layout-with-rail")}>
        <main className="min-w-0">
          <header className="asset-compact-header">
            <div>
              <p className="soc-compact-eyebrow">Assets · Endpoint fleet</p>
              <div className="flex flex-wrap items-center gap-3">
                <h1>Devices</h1>
                <span className="asset-source-state">{sourceLabel}</span>
              </div>
              <p>
                Operational inventory first: risk, health, policy, patch state and last-seen context in one working
                table.
              </p>
            </div>
            <div className="soc-header-kpis" aria-label="Fleet summary">
              <span>
                <b>{inventoryUnavailable ? "—" : data.summary.total}</b> managed
              </span>
              <span>
                <b>{inventoryUnavailable ? "—" : needsAttention}</b> attention
              </span>
              <span>
                <b>{inventoryUnavailable ? "—" : `${data.summary.agentCoverage}%`}</b> agent coverage
              </span>
              <span>
                <b>{inventoryUnavailable ? "—" : `${patchCurrent}/${data.devices.length}`}</b> patch current
              </span>
            </div>
          </header>

          <div className="asset-command-bar" aria-label="Device inventory actions">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              <Button
                disabled={refreshing}
                onClick={() => refresh(() => router.refresh())}
                title="Reload the latest stored device reports"
                size="sm"
                variant="outline"
              >
                <RefreshCcw /> {refreshing ? "Refreshing…" : "Refresh inventory"}
              </Button>
              <Button disabled={!filteredDevices.length} onClick={exportCurrentView} size="sm" variant="outline">
                <Download /> Export current view
              </Button>
              <Button asChild size="sm" variant="outline">
                <Link href="/agents"><Plus /> Manage enrollment</Link>
              </Button>
            </div>
            <span>
              {filteredDevices.length} visible · {canManage ? "Managed actions enabled" : "View-only scope"}
            </span>
          </div>

          <nav aria-label="Device inventory views" className="identity-view-tabs ie-view-tabs asset-view-tabs">
            {(
              [
                ["inventory", "Inventory"],
                ["attention", `Needs attention (${needsAttention})`],
                ["isolated", `Isolated (${data.summary.isolated})`],
                ["patches", "Patch review"],
              ] as const
            ).map(([value, label]) => (
              <button
                className={cn("identity-view-tab", tab === value && "identity-view-tab-active")}
                key={value}
                onClick={() => {
                  setTab(value);
                  setPage(1);
                }}
                type="button"
              >
                {label}
              </button>
            ))}
          </nav>

          <section className="asset-directory-shell" aria-label="Device inventory">
            <div className="identity-directory-toolbar ie-directory-toolbar">
              <SavedViewBar
                className="identity-saved-views"
                currentState={workspaceView}
                defaultViews={recommendedDeviceViews}
                onApply={(view) => {
                  setWorkspaceView(view);
                  setPage(1);
                }}
                onReset={resetView}
                storageKey="insideer-eye.devices.saved-views"
              />
              <div className="identity-directory-controls device-directory-controls">
                {visualScope ? (
                  <Button
                    onClick={() => setVisualScope(null)}
                    size="sm"
                    variant="outline"
                    title={`Clear ${visualScope.label}`}
                  >
                    <X /> {visualScope.ids.length} in visual scope
                  </Button>
                ) : null}
                <div className="relative min-w-0 flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    aria-label="Search devices"
                    className="h-9 pl-9"
                    onChange={(event) => setFilter("query", event.target.value)}
                    placeholder="Search hostname, user, IP address or tag…"
                    value={filters.query}
                  />
                  {filters.query ? (
                    <button
                      aria-label="Clear search"
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      onClick={() => setFilter("query", "")}
                      type="button"
                    >
                      <X className="size-4" />
                    </button>
                  ) : null}
                </div>
                <DeviceFilterSelect
                  label="All departments"
                  onChange={(value) => setFilter("department", value)}
                  options={["all", ...data.filterOptions.departments]}
                  value={filters.department}
                />
                <DeviceFilterSelect
                  label="All risk levels"
                  onChange={(value) => setFilter("risk", value as DeviceFilters["risk"])}
                  options={["all", "critical", "high", "medium", "low"]}
                  value={filters.risk}
                />
                <DeviceFilterSelect
                  label="All status"
                  onChange={(value) => setFilter("status", value as DeviceFilters["status"])}
                  options={["all", "online", "degraded", "isolated", "offline"]}
                  value={filters.status}
                />
                <Button
                  aria-expanded={showFilters}
                  onClick={() => setShowFilters((current) => !current)}
                  size="sm"
                  variant="outline"
                >
                  <Filter /> More
                </Button>
              </div>
              {showFilters ? (
                <div className="identity-advanced-filter-row">
                  <DeviceFilterSelect
                    label="All platforms"
                    onChange={(value) => setFilter("os", value as DeviceFilters["os"])}
                    options={["all", "Windows", "Linux", "macOS"]}
                    value={filters.os}
                  />
                  <DeviceFilterSelect
                    label="All policies"
                    onChange={(value) => setFilter("policy", value)}
                    options={["all", ...data.filterOptions.policies]}
                    value={filters.policy}
                  />
                  <DeviceFilterSelect
                    label="All patch states"
                    onChange={(value) => setFilter("patch", value as DeviceFilters["patch"])}
                    options={["all", "current", "important", "critical", "unknown"]}
                    value={filters.patch}
                  />
                  <WorkspaceModeSwitcher
                    onChange={(mode) => setWorkspaceField("mode", mode)}
                    value={workspaceView.mode}
                  />
                  <Button onClick={resetView} size="sm" variant="ghost">
                    <RotateCcw /> Reset all
                  </Button>
                </div>
              ) : null}
            </div>

            {!data.devices.length && data.availability ? (
              <DataState
                state={data.availability.state}
                title={sourceLabel}
                description={data.availability.detail}
                provenance={data.availability.source === "none" ? "Device inventory" : data.availability.source}
              />
            ) : (
              <DeviceDirectoryTable
                devices={pageDevices}
                onOpen={openDeviceDetails}
                onPageChange={setPage}
                onPageSizeChange={(size) => {
                  setWorkspaceField("pageSize", size);
                  setPage(1);
                }}
                onReset={resetView}
                onSelect={toggleSelected}
                onSelectAll={togglePageSelection}
                onSort={toggleSort}
                page={currentPage}
                pageSize={pageSize}
                selectedId={previewId}
                selectedIds={selectedIds}
                sort={sort}
                total={filteredDevices.length}
                totalPages={totalPages}
              />
            )}
          </section>

          <details className="asset-visual-analysis">
            <summary>
              <span>
                <HardDrive className="size-4" /> Visual fleet analysis
              </span>
              <span>
                Secondary topology and risk distribution · {riskDistribution.critical} critical /{" "}
                {riskDistribution.high} high
              </span>
            </summary>
            <div className="asset-visual-analysis-grid">
              <FleetTopology devices={data.devices} onSelect={openDeviceDetails} onScopeChange={setVisualScope} />
              <FleetMatrix
                devices={data.devices}
                onSelectCell={(platform, state) => {
                  setWorkspaceView((current) => ({ ...current, os: platform, status: state }));
                  setPage(1);
                }}
              />
            </div>
          </details>
        </main>

        {previewDevice ? (
          <DeviceDetailPanel
            canIsolate={canIsolate}
            canManage={canManage}
            className="hidden 2xl:flex"
            device={previewDevice}
            onAction={setAction}
            onClose={() => setPreviewId(null)}
          />
        ) : null}
      </div>

      {selectedIds.size > 0 ? (
        <div className="identity-bulk-bar">
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-sm font-semibold text-primary">
            {selectedIds.size}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">Devices selected</p>
            <p className="text-sm text-muted-foreground">Bulk actions remain governed and auditable.</p>
          </div>
          {canManage ? (
            <Button onClick={() => setAction("scan")} size="sm" variant="outline">
              Connection test
            </Button>
          ) : null}
          {canManage ? (
            <Button onClick={() => setAction("collect-logs")} size="sm" variant="outline">
              Collect snapshot
            </Button>
          ) : null}
          {canManage ? (
            <Button onClick={() => setAction("flush-queue")} size="sm" variant="outline">
              Flush queue
            </Button>
          ) : null}
          <Button
            aria-label="Clear device selection"
            onClick={() => setSelectedIds(new Set())}
            size="icon-sm"
            variant="ghost"
          >
            <X />
          </Button>
        </div>
      ) : null}

      {notice ? (
        <div className="enterprise-notice" role="status">
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-success/10 text-success">
            <ShieldCheck className="size-4" />
          </span>
          <div>
            <p className="text-sm font-semibold">Workspace update</p>
            <p className="mt-1 text-sm leading-5 text-muted-foreground">{notice}</p>
          </div>
        </div>
      ) : null}

      {previewDevice ? (
        <div className="2xl:hidden">
          <Drawer
            description={`${previewDevice.displayName} · ${previewDevice.department}`}
            level="focus"
            onOpenChange={setDetailsOpen}
            open={detailsOpen}
            title={previewDevice.hostname}
          >
            <DeviceDetailPanel
              canIsolate={canIsolate}
              canManage={canManage}
              device={previewDevice}
              embedded
              onAction={setAction}
              onClose={() => setDetailsOpen(false)}
            />
          </Drawer>
        </div>
      ) : null}

      <DeviceActionDialog
        action={action}
        deviceIds={actionTargets()}
        onClose={() => setAction(null)}
        onComplete={(message) => {
          setAction(null);
          setSelectedIds(new Set());
          notify(message);
        }}
      />
    </PageContainer>
  );
}
