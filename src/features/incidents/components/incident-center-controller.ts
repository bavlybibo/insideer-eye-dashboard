"use client";

import { useMemo, useState } from "react";

import {
  defaultIncidentView,
  tacticLabel,
  type IncidentWorkspaceState,
  useWideViewport,
} from "@/features/incidents/components/incident-center-config";
import { useWorkspaceViewState } from "@/hooks/use-workspace-view-state";
import type {
  IncidentAction,
  IncidentCenterData,
} from "@/types/incident";

export function useIncidentCenterController(data: IncidentCenterData) {
  const {
    state,
    setState,
    setField,
    resetState,
  } = useWorkspaceViewState<IncidentWorkspaceState>({
    storageKey: "insideer-eye.incidents.enterprise-workspace",
    defaults: defaultIncidentView,
  });
  const [selectedId, setSelectedId] = useState<string | null>(
    () => data.incidents[0]?.id ?? null,
  );
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [action, setAction] = useState<IncidentAction | null>(null);
  const [notice, setNotice] = useState("");
  const [canvasExpanded, setCanvasExpanded] = useState(true);
  const wide = useWideViewport();

  const incidents = useMemo(() => {
    const needle = state.query.trim().toLowerCase();

    return data.incidents.filter((incident) => {
      if (
        state.tab === "open" &&
        ["resolved", "false-positive"].includes(incident.status)
      ) {
        return false;
      }
      if (state.tab === "critical" && incident.severity !== "critical") {
        return false;
      }
      if (state.tab === "assigned" && incident.assignee === "Unassigned") {
        return false;
      }
      if (state.tab === "contained" && incident.status !== "contained") {
        return false;
      }
      if (
        needle &&
        ![
          incident.id,
          incident.title,
          incident.summary,
          incident.department,
          incident.assignee,
          tacticLabel[incident.category].tactic,
        ].some((value) => value.toLowerCase().includes(needle))
      ) {
        return false;
      }
      if (
        state.severity !== "all" &&
        incident.severity !== state.severity
      ) {
        return false;
      }
      if (state.status !== "all" && incident.status !== state.status) {
        return false;
      }
      if (state.category !== "all" && incident.category !== state.category) {
        return false;
      }
      return true;
    });
  }, [data.incidents, state]);

  const totalPages = Math.max(
    1,
    Math.ceil(incidents.length / state.pageSize),
  );
  const currentPage = Math.min(page, totalPages);
  const pageIncidents = incidents.slice(
    (currentPage - 1) * state.pageSize,
    currentPage * state.pageSize,
  );
  const selectedIncident =
    data.incidents.find((incident) => incident.id === selectedId) ??
    data.incidents[0] ??
    null;
  const severityDistribution = useMemo(
    () => ({
      critical: data.incidents.filter(
        (incident) => incident.severity === "critical",
      ).length,
      high: data.incidents.filter((incident) => incident.severity === "high")
        .length,
      medium: data.incidents.filter(
        (incident) => incident.severity === "medium",
      ).length,
      low: data.incidents.filter((incident) => incident.severity === "low")
        .length,
    }),
    [data.incidents],
  );

  function showNotice(message: string) {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 3600);
  }

  function openIncident(id: string) {
    setSelectedId(id);
    if (!wide) setDetailsOpen(true);
  }

  function toggleSelection(id: string) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAllVisible() {
    setSelectedIds((current) => {
      const next = new Set(current);
      const allSelected =
        pageIncidents.length > 0 &&
        pageIncidents.every((incident) => next.has(incident.id));

      pageIncidents.forEach((incident) => {
        if (allSelected) next.delete(incident.id);
        else next.add(incident.id);
      });
      return next;
    });
  }

  function exportVisibleIncidents() {
    const rows = incidents.map((incident) => [
      incident.id,
      incident.title,
      incident.severity,
      incident.status,
      incident.department,
      incident.assignee,
      incident.confidence,
      incident.updatedAt,
    ]);
    const csv = [
      [
        "Incident",
        "Title",
        "Severity",
        "Status",
        "Department",
        "Assignee",
        "Confidence",
        "Updated",
      ],
      ...rows,
    ]
      .map((row) =>
        row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(","),
      )
      .join("\n");
    const url = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "insideer-eye-incidents.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  function resetView() {
    resetState();
    setPage(1);
  }

  return {
    action,
    canvasExpanded,
    currentPage,
    detailsOpen,
    exportVisibleIncidents,
    incidents,
    notice,
    openIncident,
    pageIncidents,
    resetView,
    selectedIds,
    selectedIncident,
    setAction,
    setCanvasExpanded,
    setDetailsOpen,
    setField,
    setPage,
    setSelectedId,
    setSelectedIds,
    setState,
    severityDistribution,
    showNotice,
    state,
    toggleAllVisible,
    toggleSelection,
    totalPages,
    wide,
  };
}
