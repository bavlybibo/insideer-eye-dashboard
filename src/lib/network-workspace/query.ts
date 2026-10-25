import type { NetworkWorkspaceRecord, WorkspaceRecordKind } from "@/types/network-workspace-read";
import type { NetworkSourceClass } from "@/types/network-sensor";

export const sourceLabels: Record<NetworkSourceClass, string> = { AGENT_DERIVED: "Endpoint Agent", NETWORK_SENSOR: "Network Sensor", CORRELATED: "Correlated" };
export const kindLabels: Record<WorkspaceRecordKind, string> = { endpoint: "Endpoint sockets", flow: "Flows", dns: "DNS", tls: "TLS", asset: "Observed assets", sensor_health: "Sensor health", correlation: "Correlations", detection: "Detections" };
export function observationFreshness(observed: string, received: string | undefined, now: Date) {
  const age = now.getTime() - Date.parse(observed), receiptAge = received ? now.getTime() - Date.parse(received) : NaN;
  return !Number.isFinite(age) || !Number.isFinite(receiptAge) || age < -300_000 || receiptAge < -300_000 ? "UNKNOWN" as const : age > 90_000 || receiptAge > 90_000 ? "STALE" as const : "FRESH" as const;
}
export function workspaceRecordsPage(records: readonly NetworkWorkspaceRecord[], query: { source: NetworkSourceClass | "ALL"; kind: WorkspaceRecordKind | "ALL"; search: string; page: number; pageSize: number }) {
  if (!Number.isInteger(query.pageSize) || query.pageSize < 1 || query.pageSize > 100 || !Number.isInteger(query.page) || query.page < 1 || query.search.length > 200) throw new Error("Invalid bounded workspace query");
  const search = query.search.toLocaleLowerCase();
  const matches = records.filter((row) => (query.source === "ALL" || row.sourceClass === query.source) && (query.kind === "ALL" || row.kind === query.kind || (query.kind === "flow" && row.sourceClass === "AGENT_DERIVED" && row.endpointState === "connection"))
    && (!search || `${row.title} ${row.summary} ${row.providerId} ${row.sensorId ?? ""} ${row.agentId ?? ""} ${row.observationId}`.toLocaleLowerCase().includes(search)))
    .sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const pages = Math.max(1, Math.ceil(matches.length / query.pageSize)), page = Math.min(query.page, pages);
  return { rows: matches.slice((page - 1)*query.pageSize, page*query.pageSize), total: matches.length, page, pages };
}
