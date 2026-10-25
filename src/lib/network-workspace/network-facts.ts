import type { NetworkRecord } from "@/types/network-sensor";
import type { WorkspaceFact } from "@/types/network-workspace-read";

const fact = (label: string, value: unknown): WorkspaceFact => ({ label, value: String(value ?? "Not collected") });
const socket = (endpoint: { ip: string; port: number }) => `${endpoint.ip}:${endpoint.port}`;
export function networkRecordPresentation(record: NetworkRecord) {
  switch (record.recordType) {
    case "flow": return { title: `${socket(record.source)} → ${socket(record.destination)}`, summary: `${record.protocol.toUpperCase()} · ${record.direction}`, facts: [
      fact("Source address / port", socket(record.source)), fact("Destination address / port", socket(record.destination)), fact("Protocol", record.protocol),
      fact("First seen", record.firstSeen), fact("Last seen", record.lastSeen),
      fact("Bytes sent / received", `${record.bytesSourceToDestination} / ${record.bytesDestinationToSource}`),
      fact("Packets sent / received", `${record.packetsSourceToDestination} / ${record.packetsDestinationToSource}`), fact("Attribution", "Passive flow; endpoint, user and process ownership not established")] };
    case "dns": return { title: record.queryName, summary: `${record.queryType} · ${record.responseCode} · DNS metadata`, facts: [
      fact("Query name", record.queryName), fact("Query type", record.queryType), fact("Response", record.responseCode),
      fact("Client", socket(record.client)), fact("Resolver", socket(record.resolver)), fact("Answers", record.answers.join(", ") || "No answer metadata"),
      fact("Attribution", "DNS metadata only; endpoint, process and user causality not established")] };
    case "tls": return { title: record.serverName ?? socket(record.server), summary: `${record.version} · Observed TLS metadata`, facts: [
      fact("Client", socket(record.client)), fact("Server", socket(record.server)), fact("Server name", record.serverName), fact("TLS version", record.version),
      fact("Cipher", record.cipher), fact("Certificate SHA-256", record.certificateSha256), fact("Certificate subject", record.certificateSubject),
      fact("Privacy", "No TLS decryption or payload inspection; browser/process ownership not established")] };
    case "asset": return { title: `Observed asset · ${record.assetId}`, summary: record.ipAddresses.join(", ") || "Passive identifiers", facts: [
      fact("First seen", record.firstSeen), fact("Last seen", record.lastSeen), fact("IP addresses", record.ipAddresses.join(", ")),
      fact("MAC addresses", record.macAddresses.join(", ") || "Not observed"), fact("Hostnames", record.hostnames.join(", ") || "Not observed"),
      fact("Identity", record.identityState), fact("Management", "Passive observation; not a managed endpoint")] };
    case "sensor_health": return { title: `Sensor · ${record.sensorId}`, summary: "Source readiness and collection limits", facts: [
      fact("Source states", Object.entries(record.sourceStates).map(([name, state]) => `${name}: ${state}`).join(", ")),
      fact("Last source record", record.lastSourceRecordAt), fact("Last successful receipt", record.lastSuccessfulIngestAt),
      fact("Queue depth", record.queueDepth), fact("Queue utilization", `${record.queueUtilizationPercent}%`), fact("Dropped records", record.droppedRecords),
      fact("Parse failures", record.parseFailures), fact("Version", record.sensorVersion)] };
    case "correlation": return { title: "Potential endpoint association", summary: `${record.method.replaceAll("_", " ")} · ${record.confidence}% confidence`, facts: [
      fact("Relationship type", record.method), fact("Confidence", `${record.confidence}%`), fact("Window start", record.windowStart), fact("Window end", record.windowEnd),
      fact("Network input", record.networkObservationId), fact("Endpoint claim", record.endpointId ?? record.deviceId ?? "Not supplied"),
      fact("Source providers", `Network Sensor ${record.quality.providerId}; endpoint authority not established`),
      fact("Authority", "Correlation only; no confirmed endpoint, user, process or managed ownership")] };
    case "detection": return { title: record.title, summary: `${record.severity} · Score ${record.score} · Read-only detection`, facts: [
      fact("Rule", record.ruleId), fact("Rule version", record.ruleVersion), fact("Matched facts", record.matchedFacts.join("; ")),
      fact("Source completeness", record.completeness), fact("Source limitations", record.missingEvidence.join("; ") || "None declared"),
      fact("Promotion", "Production alert and incident promotion disabled")] };
  }
}
