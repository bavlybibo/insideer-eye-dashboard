import type { NetworkWorkspaceReadModel } from "@/types/network-workspace-read";
import { sourceLabels } from "@/lib/network-workspace/query";

const sensorMessages: Record<NetworkWorkspaceReadModel["sensorState"], string> = {
  NO_NETWORK_SENSOR_CONFIGURED: "No Network Sensor is configured for this read source.",
  NETWORK_SENSOR_DISABLED: "Network Sensor is disabled. Endpoint Agent observations remain available independently.",
  NETWORK_SENSOR_NO_DATA: "Network Sensor has no retained observations in this scope.",
  NETWORK_SENSOR_STALE: "Network Sensor observations are stale. Recent ingest does not refresh source evidence.",
  NETWORK_SENSOR_DEGRADED: "Network Sensor visibility is degraded. Source limits or rejected records are shown separately.",
  NETWORK_SENSOR_AVAILABLE: "Network Sensor observations are available as read-only source evidence. Live capture qualification is pending.",
  NETWORK_SENSOR_UNAVAILABLE: "Network Sensor read source is unavailable. Other provider data is preserved.",
  NETWORK_SENSOR_RESTRICTED: "Network Sensor detail is restricted by the current read permissions.",
  NETWORK_SENSOR_LOADING: "Network Sensor observations are loading. Existing source data remains available.",
};
export function NetworkProviderState({ model }: { model: NetworkWorkspaceReadModel }) {
  return <section className="flex flex-wrap items-center justify-between gap-4 border-b border-border py-4 text-xs leading-6" aria-label="Network visibility" aria-busy={model.providers.some((provider) => provider.state === "LOADING")}>
    <div><strong className="font-medium">{model.visibility === "AGENT_DERIVED_ONLY" ? "Endpoint Agent visibility only" : model.visibility === "NO_NETWORK_VISIBILITY" ? "No network visibility established" : "Source-aware network visibility"}</strong>
      <p className="mt-1 text-muted-foreground">{sensorMessages[model.sensorState]}</p></div>
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">{model.providers.filter((provider) => provider.sourceClass !== "CORRELATED" || model.records.some((row) => row.sourceClass === "CORRELATED") || provider.state === "UNAVAILABLE").map((provider) =>
      <li key={provider.sourceClass}><span>{sourceLabels[provider.sourceClass]}</span> · {provider.state.toLowerCase().replaceAll("_", " ")}{provider.rejected ? ` · ${provider.rejected} rejected record(s)` : ""}</li>)}</ul>
  </section>;
}
