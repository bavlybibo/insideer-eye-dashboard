"use client";

import { Activity, Clipboard, Cpu, Database, FileInput, Files, KeyRound, Monitor, Network, UserRoundCheck, Usb } from "lucide-react";

import { cn } from "@/lib/utils";
import { linuxReadOnlyCapabilities } from "@/lib/agents/provider-profile";
import type { AgentCapabilityId, AgentSensorSnapshot } from "@/types/agent-control-plane";

export const canonicalAgentSensorIds = [
  "health",
  "process_activity",
  "registry_activity",
  "data_movement",
  "network_attribution",
  "usb_port_monitoring",
  "foreground_activity",
  "clipboard_activity",
  "removable_transfer_correlation",
  "safe_commands",
  "session_presence",
] as const satisfies readonly AgentCapabilityId[];

type CanonicalAgentSensorId = (typeof canonicalAgentSensorIds)[number] | "software_inventory";
type CanonicalAgentSensorSnapshot = Omit<AgentSensorSnapshot, "id"> & { id: CanonicalAgentSensorId };

export function canonicalAgentSensors(sensors: AgentSensorSnapshot[], platform?: string): CanonicalAgentSensorSnapshot[] {
  const ids: readonly CanonicalAgentSensorId[] = platform === "linux" ? linuxReadOnlyCapabilities
    : platform === "mixed" ? [...canonicalAgentSensorIds, "software_inventory"] : canonicalAgentSensorIds;
  return ids.map((id) => {
    const observed = sensors.find((sensor) => sensor.id === id);
    if (!observed) return { id, state: "not_supported", supported: false };

    // Development fixtures before the 1.4 contract used `healthy` for an active sensor.
    return {
      ...observed,
      id,
      state: (observed.state as string) === "healthy" ? "active" : observed.state,
    };
  });
}

const sensorIcon: Record<CanonicalAgentSensorId, typeof Activity> = {
  health: Activity,
  process_activity: Cpu,
  registry_activity: Database,
  data_movement: Files,
  network_attribution: Network,
  usb_port_monitoring: Usb,
  foreground_activity: Monitor,
  clipboard_activity: Clipboard,
  removable_transfer_correlation: FileInput,
  safe_commands: KeyRound,
  session_presence: UserRoundCheck,
  software_inventory: Database,
};

const sensorLabel: Record<CanonicalAgentSensorId, string> = {
  health: "Health",
  process_activity: "Processes",
  registry_activity: "Registry",
  data_movement: "File movement",
  network_attribution: "Network",
  usb_port_monitoring: "USB ports",
  foreground_activity: "Foreground",
  clipboard_activity: "Clipboard",
  removable_transfer_correlation: "Removable transfer",
  safe_commands: "Safe commands",
  session_presence: "Session presence",
  software_inventory: "Software inventory",
};

export function AgentSensorConstellation({
  sensors,
  selected,
  onSelect,
  centerLabel = "Agent",
  centerDetail,
  compact = false,
  platform,
}: {
  sensors: AgentSensorSnapshot[];
  selected?: AgentCapabilityId;
  onSelect?: (sensor: AgentCapabilityId) => void;
  centerLabel?: string;
  centerDetail?: string;
  compact?: boolean;
  platform?: string;
}) {
  const normalized = canonicalAgentSensors(sensors, platform);

  const activeCount = normalized.filter((sensor) => sensor.state === "active").length;

  return (
    <section className={cn("agent-sensor-matrix", compact && "agent-sensor-matrix-compact")}>
      <header className="agent-sensor-matrix-summary">
        <span>
          <strong>{centerLabel}</strong>
          <small>{centerDetail ?? "endpoint"}</small>
        </span>
        <span>
          <strong>{activeCount}/{platform === "linux" || platform === "mixed" ? normalized.filter((sensor) => sensor.supported).length : normalized.length}</strong>
          <small>active capabilities</small>
        </span>
      </header>
      <div className="agent-sensor-matrix-grid">
        {normalized.map((sensor) => {
          const Icon = sensorIcon[sensor.id];
          const content = (
            <>
              <span className="agent-sensor-matrix-icon">
                <Icon />
              </span>
              <span className="agent-sensor-matrix-copy">
                <strong>{sensorLabel[sensor.id]}</strong>
                <small>{sensor.state.replaceAll("_", " ")}</small>
              </span>
              {!compact ? (
                <span className="agent-sensor-matrix-quality">
                  <small>{sensor.quality?.collectionMode?.replaceAll("_", " ") ?? "No quality report"}</small>
                  <small>{sensor.quality?.coverage ?? (sensor.supported ? "unknown coverage" : "not supported")}</small>
                </span>
              ) : null}
            </>
          );
          const common = {
            className: cn("agent-sensor-matrix-item", selected === sensor.id && "agent-sensor-matrix-item-selected"),
            "data-state": sensor.state,
            "aria-label": `${sensorLabel[sensor.id]} capability: ${sensor.state.replaceAll("_", " ")}`,
          };
          return onSelect ? (
            <button {...common} type="button" key={sensor.id} onClick={() => onSelect(sensor.id)}>
              {content}
            </button>
          ) : (
            <div {...common} key={sensor.id}>
              {content}
            </div>
          );
        })}
      </div>
    </section>
  );
}
