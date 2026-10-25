"use client";

import { cn } from "@/lib/utils";

import type { EndpointSelection, WorkspaceTab } from "./endpoint-control-model";
import { EndpointOverview } from "./endpoint-control-overview";
import { NetworkView } from "./endpoint-control-network-panel";
import { ProcessView } from "./endpoint-control-process-panel";
import { RegistryView } from "./endpoint-control-registry-panel";
import { UserContextView } from "./endpoint-control-user-context-panel";
import { UsbFilesView } from "./endpoint-control-usb-files-panel";
import { PolicyView, TelemetryView } from "./endpoint-control-tab-panels";
import { EndpointControlFileActivitySections } from "./endpoint-control-file-activity-sections";
import {
  DetectionOperationsView,
  EnterpriseView,
  ExposureView,
  HuntingView,
  InvestigationView,
  RuntimeReadinessView,
} from "./endpoint-control-security-panels";
const tabs: Array<{ id: WorkspaceTab; label: string }> = [
  { id: "overview", label: "Command overview" },
  { id: "processes", label: "Process trust" },
  { id: "user-context", label: "Foreground & clipboard" },
  { id: "network", label: "Network surface" },
  { id: "usb-files", label: "USB & transfers" },
  { id: "registry", label: "Registry persistence" },
  { id: "detection", label: "Detection" },
  { id: "investigation", label: "Investigation" },
  { id: "exposure", label: "Exposure" },
  { id: "enterprise", label: "Enterprise" },
  { id: "hunting", label: "Hunting" },
  { id: "runtime-readiness", label: "Runtime readiness" },
  { id: "policy", label: "Policy & health" },
  { id: "telemetry", label: "Telemetry truth" },
];

export function EndpointDetailTabs({ tab, setTab }: { tab: WorkspaceTab; setTab: (tab: WorkspaceTab) => void }) {
  return (
    <div className="scrollbar-none flex min-w-0 gap-1 overflow-x-auto border-b border-border/70 bg-background/15 px-2 pt-2">
      {tabs.map((item) => (
        <button
          className={cn(
            "relative min-h-10 shrink-0 px-3 text-xs font-semibold text-muted-foreground transition hover:text-foreground",
            tab === item.id &&
              "text-primary after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full after:bg-primary",
          )}
          key={item.id}
          onClick={() => setTab(item.id)}
          type="button"
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

export function EndpointControlDetails({ selection, tab }: { selection: EndpointSelection; tab: WorkspaceTab }) {
  const { agent, activity } = selection;
  if (agent.os === "linux" && ["registry", "enterprise"].includes(tab)) return <p className="p-4 text-sm text-muted-foreground">NOT_SUPPORTED_BY_PROVIDER · This Windows provider is unavailable for read-only Linux.</p>;
  if (tab === "processes") return <ProcessView activity={activity} agentId={agent.id} />;
  if (tab === "user-context") return <UserContextView selection={selection} />;
  if (tab === "network") return <NetworkView activity={activity} agentId={agent.id} />;
  if (tab === "usb-files" && agent.os === "linux") return <div className="p-3"><p className="mb-3 text-sm text-muted-foreground">NOT_SUPPORTED_BY_PROVIDER · USB inventory, removable transfer correlation and USB response are unavailable. Linux file observations do not prove copy causality.</p><EndpointControlFileActivitySections activity={activity} agentId={agent.id} /></div>;
  if (tab === "usb-files") return <UsbFilesView activity={activity} agentId={agent.id} />;
  if (tab === "registry") return <RegistryView agent={agent} />;
  if (tab === "detection") return <DetectionOperationsView agent={agent} />;
  if (tab === "investigation") return <InvestigationView agent={agent} />;
  if (tab === "exposure") return <ExposureView agent={agent} />;
  if (tab === "enterprise") return <EnterpriseView agent={agent} />;
  if (tab === "hunting") return <HuntingView agent={agent} />;
  if (tab === "runtime-readiness") return <RuntimeReadinessView agent={agent} />;
  if (tab === "policy") return <PolicyView agent={agent} />;
  if (tab === "telemetry") return <TelemetryView activity={activity} agent={agent} />;
  return <EndpointOverview activity={activity} platform={agent.os} />;
}
