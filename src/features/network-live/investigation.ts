export type NetworkInvestigationFilter = { query: string; protocol: string; scope: string; reviewOnly: boolean };
type PathObservation = {
  destination: string;
  processName: string;
  hostname?: string;
  deviceId?: string;
  userId?: string;
  protocol?: string;
  remotePort?: number;
  localPort?: number;
  addressScope?: string;
  approved?: boolean;
  severity: string;
};
export function filterNetworkObservations<T extends PathObservation>(
  rows: readonly T[],
  filter: NetworkInvestigationFilter,
): T[] {
  const query = filter.query.trim().toLowerCase();
  return rows.filter(
    (row) =>
      (!query ||
        [row.destination, row.processName, row.hostname, row.deviceId, row.userId, row.remotePort, row.localPort]
          .join(" ")
          .toLowerCase()
          .includes(query)) &&
      (!filter.protocol || row.protocol?.toLowerCase() === filter.protocol) &&
      (!filter.scope ||
        (filter.scope === "unknown"
          ? !["public", "private", "loopback"].includes(row.addressScope ?? "")
          : row.addressScope === filter.scope)) &&
      (!filter.reviewOnly || row.approved === false || ["high", "critical"].includes(row.severity)),
  );
}
