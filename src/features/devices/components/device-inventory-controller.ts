"use client";

import { useMemo, useState } from "react";

import type { VisualScope } from "@/components/experience/operational-intelligence-visuals";
import type { DeviceSortKey } from "@/features/devices/components/device-directory-table";
import { downloadDeviceInventoryCsv } from "@/features/devices/components/device-inventory-export";
import {
  defaultDeviceView,
  recommendedDeviceViews,
  type DeviceTab,
  type DeviceWorkspaceView,
} from "@/features/devices/components/device-inventory-view-model";
import { useWorkspaceViewState } from "@/hooks/use-workspace-view-state";
import type {
  DeviceAction,
  DeviceFilters,
  DeviceInventoryData,
} from "@/types/device";

export { recommendedDeviceViews } from "@/features/devices/components/device-inventory-view-model";
export type { DeviceTab, DeviceWorkspaceView } from "@/features/devices/components/device-inventory-view-model";

export function needsDeviceReview(device: DeviceInventoryData["devices"][number]) {
  return device.riskScore >= 65 || device.status !== "online" || device.patchStatus !== "current";
}

export function useDeviceInventoryController(data: DeviceInventoryData) {
  const {
    state: workspaceView,
    setState: setWorkspaceView,
    setField: setWorkspaceField,
    resetState: resetWorkspaceView,
  } = useWorkspaceViewState<DeviceWorkspaceView>({
    storageKey: "insideer-eye.devices.workspace-view",
    defaults: defaultDeviceView,
  });
  const [tab, setTab] = useState<DeviceTab>("inventory");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [action, setAction] = useState<DeviceAction | null>(null);
  const [notice, setNotice] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const [visualScope, setVisualScope] = useState<VisualScope>(null);

  const filters = useMemo<DeviceFilters>(
    () => ({
      query: workspaceView.query,
      os: workspaceView.os,
      department: workspaceView.department,
      risk: workspaceView.risk,
      status: workspaceView.status,
      policy: workspaceView.policy,
      patch: workspaceView.patch,
    }),
    [
      workspaceView.department,
      workspaceView.os,
      workspaceView.patch,
      workspaceView.policy,
      workspaceView.query,
      workspaceView.risk,
      workspaceView.status,
    ],
  );
  const sort = useMemo(
    () => ({
      key: workspaceView.sortKey,
      direction: workspaceView.sortDirection,
    }),
    [workspaceView.sortDirection, workspaceView.sortKey],
  );

  const filteredDevices = useMemo(() => {
    const query = filters.query.trim().toLowerCase();

    return data.devices
      .filter((device) => {
        if (tab === "attention" && !needsDeviceReview(device)) return false;
        if (tab === "isolated" && device.status !== "isolated") return false;
        if (tab === "patches" && device.patchStatus === "current") return false;
        if (
          query &&
          ![
            device.hostname,
            device.displayName,
            device.user,
            device.userEmail,
            device.ipAddress,
            ...device.tags,
          ].some((value) => value.toLowerCase().includes(query))
        ) {
          return false;
        }
        if (filters.os !== "all" && device.os !== filters.os) return false;
        if (
          filters.department !== "all" &&
          device.department !== filters.department
        ) {
          return false;
        }
        if (filters.risk !== "all" && device.riskLevel !== filters.risk) {
          return false;
        }
        if (filters.status !== "all" && device.status !== filters.status) {
          return false;
        }
        if (filters.policy !== "all" && device.policy !== filters.policy) {
          return false;
        }
        if (filters.patch !== "all" && device.patchStatus !== filters.patch) {
          return false;
        }
        if (visualScope && !visualScope.ids.includes(device.id)) return false;
        return true;
      })
      .sort((left, right) => {
        const leftValue = left[sort.key];
        const rightValue = right[sort.key];
        const result =
          typeof leftValue === "number" && typeof rightValue === "number"
            ? leftValue - rightValue
            : String(leftValue).localeCompare(String(rightValue));
        return sort.direction === "asc" ? result : -result;
      });
  }, [data.devices, filters, sort, tab, visualScope]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredDevices.length / workspaceView.pageSize),
  );
  const currentPage = Math.min(page, totalPages);
  const pageDevices = filteredDevices.slice(
    (currentPage - 1) * workspaceView.pageSize,
    currentPage * workspaceView.pageSize,
  );
  const previewDevice =
    data.devices.find((device) => device.id === previewId) ?? null;
  const riskDistribution = useMemo(
    () => ({
      critical: data.devices.filter(
        (device) => device.riskLevel === "critical",
      ).length,
      high: data.devices.filter((device) => device.riskLevel === "high").length,
      medium: data.devices.filter((device) => device.riskLevel === "medium")
        .length,
      low: data.devices.filter((device) => device.riskLevel === "low").length,
    }),
    [data.devices],
  );
  const patchCurrent = useMemo(
    () =>
      data.devices.filter((device) => device.patchStatus === "current").length,
    [data.devices],
  );

  function openDeviceDetails(id: string) {
    setPreviewId(id);
    setDetailsOpen(true);
  }

  function setFilter<Key extends keyof DeviceFilters>(
    key: Key,
    value: DeviceFilters[Key],
  ) {
    setWorkspaceView((current) => ({ ...current, [key]: value }));
    setPage(1);
  }

  function toggleSort(key: DeviceSortKey) {
    if (workspaceView.sortKey === key) {
      setWorkspaceField(
        "sortDirection",
        workspaceView.sortDirection === "asc" ? "desc" : "asc",
      );
      return;
    }
    setWorkspaceView((current) => ({
      ...current,
      sortKey: key,
      sortDirection:
        key === "hostname" || key === "user" || key === "department"
          ? "asc"
          : "desc",
    }));
  }

  function toggleSelected(id: string) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function togglePageSelection() {
    setSelectedIds((current) => {
      const next = new Set(current);
      const allPageSelected =
        pageDevices.length > 0 &&
        pageDevices.every((device) => next.has(device.id));
      if (allPageSelected) {
        pageDevices.forEach((device) => next.delete(device.id));
      } else {
        pageDevices.forEach((device) => next.add(device.id));
      }
      return next;
    });
  }

  function actionTargets() {
    if (selectedIds.size > 0) return Array.from(selectedIds);
    return previewDevice ? [previewDevice.id] : [];
  }

  function notify(message: string) {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 3600);
  }

  function exportCurrentView() {
    if (filteredDevices.length === 0) return;
    downloadDeviceInventoryCsv(filteredDevices);
    notify(`Exported ${filteredDevices.length} visible devices.`);
  }

  function resetView() {
    resetWorkspaceView();
    setPage(1);
  }

  return {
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
    pageSize: workspaceView.pageSize,
    patchCurrent,
    previewDevice,
    previewId,
    recommendedDeviceViews,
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
    showFilters,
    sort,
    tab,
    togglePageSelection,
    toggleSelected,
    toggleSort,
    totalPages,
    visualScope,
    workspaceView,
    setFilter,
  };
}
