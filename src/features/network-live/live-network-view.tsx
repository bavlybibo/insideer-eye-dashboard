
import { Activity, AlertTriangle, Cpu, Globe2 } from "lucide-react";
import type { ReactNode } from "react";

import { LivePage, LiveTable, MetricGrid } from "@/components/operational/live-operations-ui";
import { StatusLabel } from "@/components/ui/badge";
import { LiveTableClient } from "@/components/operational/live-table-client";
import type { getLiveNetwork } from "@/services/operational-views.service";
import type { getLiveNetworkSensors } from "@/services/operational-network.service";
import type { OperationalAlertCenterData } from "@/types/operational-alert";
import type { AwaitedReturn } from "@/types/util";

type NetworkData = AwaitedReturn<typeof getLiveNetwork>;
type SensorData = AwaitedReturn<typeof getLiveNetworkSensors>;
type NetworkView =
  | "overview"
  | "connections"
  | "domains"
  | "events"
  | "assets"
  | "investigations"
  | "sensors";

export function LiveNetworkView({
  data,
  view,
  alerts,
  sensors,
  embedded = false,
}: {
  data: NetworkData;
  view: NetworkView;
  alerts?: OperationalAlertCenterData;
  sensors?: SensorData;
  embedded?: boolean;
}) {
  const domainGroups = new Map<string, {
    count: number;
    processes: Set<string>;
    last: string;
    elevated: number;
  }>();
  for (const path of data.paths) {
    const group = domainGroups.get(path.destination) ?? {
      count: 0,
      processes: new Set<string>(),
      last: path.observedAt,
      elevated: 0,
    };
    group.count += 1;
    group.processes.add(path.processName);
    if (path.observedAt > group.last) group.last = path.observedAt;
    if (["high", "critical"].includes(path.severity)) group.elevated += 1;
    domainGroups.set(path.destination, group);
  }

  const assetGroups = new Map<string, {
    hostname: string;
    deviceId?: string;
    count: number;
    destinations: Set<string>;
    processes: Set<string>;
    last: string;
  }>();
  for (const path of data.paths) {
    const key = path.deviceId ?? path.hostname ?? "unattributed";
    const group = assetGroups.get(key) ?? {
      hostname: path.hostname ?? key,
      deviceId: path.deviceId,
      count: 0,
      destinations: new Set<string>(),
      processes: new Set<string>(),
      last: path.observedAt,
    };
    group.count += 1;
    group.destinations.add(path.destination);
    group.processes.add(path.processName);
    if (path.observedAt > group.last) group.last = path.observedAt;
    assetGroups.set(key, group);
  }

  const titles: Record<NetworkView, string> = {
    overview: "Network",
    connections: "Connections",
    domains: "Destinations",
    events: "Network events",
    assets: "Endpoint network assets",
    investigations: "Network investigations",
    sensors: "Network sensors",
  };
  let headers = ["Observed", "Destination", "Process", "User", "Device", "Port", "Severity"];
  let rows: ReactNode[][] = data.paths.slice(0, 1_000).map((path) => [
    new Date(path.observedAt).toLocaleString(),
    path.destination,
    path.processName,
    path.userId ?? "Not attributed",
    path.hostname ?? path.deviceId ?? "Unknown",
    path.port ?? "—",
    <StatusLabel
      key={path.id}
      tone={["high", "critical"].includes(path.severity) ? "warning" : "success"}
    >
      {path.severity}
    </StatusLabel>,
  ]);
  let empty = "No endpoint network paths have been observed.";

  if (view === "domains") {
    headers = ["Destination", "Observations", "Processes", "Elevated", "Last observed"];
    rows = [...domainGroups.entries()]
      .sort((left, right) => right[1].count - left[1].count)
      .map(([destination, group]) => [
        destination,
        group.count,
        [...group.processes].slice(0, 8).join(", "),
        group.elevated,
        new Date(group.last).toLocaleString(),
      ]);
  }
  if (view === "assets") {
    headers = ["Endpoint", "Device ID", "Connections", "Destinations", "Processes", "Last observed"];
    rows = [...assetGroups.values()].map((group) => [
      group.hostname,
      group.deviceId ?? "Not attributed",
      group.count,
      group.destinations.size,
      group.processes.size,
      new Date(group.last).toLocaleString(),
    ]);
  }
  if (view === "investigations") {
    const items = (alerts?.alerts ?? []).filter((alert) => alert.destination || alert.processName);
    headers = ["Alert", "Severity", "Status", "Destination / process", "Occurrences", "Last observed"];
    rows = items.map((alert) => [
      alert.title,
      <StatusLabel
        key={`${alert.fingerprint}:severity`}
        tone={alert.severity === "critical" ? "danger" : "warning"}
      >
        {alert.severity}
      </StatusLabel>,
      alert.status,
      [alert.destination, alert.processName].filter(Boolean).join(" · "),
      alert.occurrenceCount,
      new Date(alert.lastObservedAt).toLocaleString(),
    ]);
    empty = "No network-related operational alerts are open.";
  }
  if (view === "sensors") {
    headers = ["Endpoint", "State", "Supported", "Site", "Last observed", "Error"];
    rows = (sensors?.sensors ?? []).map((sensor) => [
      sensor.hostname,
      <StatusLabel
        key={sensor.id}
        tone={sensor.state === "active" ? "success" : sensor.state === "error" ? "danger" : "warning"}
      >
        {sensor.state}
      </StatusLabel>,
      sensor.supported ? "Yes" : "No",
      sensor.site,
      sensor.lastObservedAt ? new Date(sensor.lastObservedAt).toLocaleString() : "Not observed",
      sensor.lastError ?? "—",
    ]);
    empty = "No network attribution sensor is enrolled.";
  }

  if (embedded) return <section className="min-w-0 py-4" aria-label="Endpoint Agent context">
    <h2 className="text-sm font-semibold">Endpoint Agent · {titles[view]}</h2>
    <p className="my-3 text-xs leading-6 text-muted-foreground">Retained endpoint-local observations. Source truth and observation references are available in the source ledger.</p>
    <LiveTableClient headers={headers} rows={rows} empty={empty} />
  </section>;
  return (
    <LivePage
      eyebrow="Endpoint network attribution"
      title={titles[view]}
      description="Privacy-safe process-to-destination metadata observed by connected Native Agents. Packet content, browser URLs and message content are not collected."
      observedAt={data.generatedAt}
    >
      <MetricGrid items={[
        { label: "Events", value: data.summary.events, detail: "Retained network observations", icon: Activity, tone: "info" },
        { label: "Destinations", value: data.summary.destinations, detail: "Unique domains or IP addresses", icon: Globe2, tone: "success" },
        { label: "Processes", value: data.summary.processes, detail: "Applications with network activity", icon: Cpu, tone: "info" },
        { label: "Elevated", value: data.summary.elevated, detail: "High or critical network signals", icon: AlertTriangle, tone: data.summary.elevated ? "warning" : "success" },
      ]} />
      <LiveTable headers={headers} rows={rows} empty={empty} />
    </LivePage>
  );
}
