"use client";

import { useEffect, useState } from "react";

import type { SavedWorkspaceView } from "@/components/shared/saved-view-bar";
import type { WorkspaceMode } from "@/components/shared/workspace-mode-switcher";
import type {
  IncidentCategory,
  IncidentSeverity,
  IncidentStatus,
} from "@/types/incident";

export type QueueTab = "open" | "critical" | "assigned" | "contained" | "all";

export type IncidentWorkspaceState = {
  tab: QueueTab;
  query: string;
  severity: IncidentSeverity | "all";
  status: IncidentStatus | "all";
  category: IncidentCategory | "all";
  mode: WorkspaceMode;
  pageSize: number;
};

export const defaultIncidentView: IncidentWorkspaceState = {
  tab: "open",
  query: "",
  severity: "all",
  status: "all",
  category: "all",
  mode: "overview",
  pageSize: 5,
};

export const recommendedIncidentViews: Array<SavedWorkspaceView<IncidentWorkspaceState>> = [
  { id: "open-incidents", name: "Open incidents", state: defaultIncidentView, system: true },
  {
    id: "critical-incidents",
    name: "Critical incidents",
    state: { ...defaultIncidentView, tab: "critical", severity: "critical" },
    system: true,
  },
  {
    id: "unassigned-incidents",
    name: "Unassigned queue",
    state: { ...defaultIncidentView, tab: "open", query: "Unassigned" },
    system: true,
  },
  {
    id: "contained-incidents",
    name: "Contained monitoring",
    state: { ...defaultIncidentView, tab: "contained", status: "contained" },
    system: true,
  },
];

export function useWideViewport() {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 1536px)");
    const sync = () => setWide(query.matches);
    const frame = window.requestAnimationFrame(sync);
    query.addEventListener("change", sync);
    return () => {
      window.cancelAnimationFrame(frame);
      query.removeEventListener("change", sync);
    };
  }, []);
  return wide;
}

export const tacticLabel: Record<IncidentCategory, { tactic: string; technique: string }> = {
  malware: { tactic: "Execution", technique: "T1059 · Command and scripting" },
  "data-protection": { tactic: "Exfiltration", technique: "T1041 · Exfiltration over C2" },
  identity: { tactic: "Privilege Access", technique: "T1078 · Valid accounts" },
  network: { tactic: "Command & Control", technique: "T1071 · Application layer protocol" },
  vulnerability: { tactic: "Initial Access", technique: "T1190 · Exploit public-facing app" },
  policy: { tactic: "Policy Control", technique: "Governed policy enforcement" },
};
