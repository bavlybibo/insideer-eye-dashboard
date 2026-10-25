import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiError } from "@/lib/api/response";
import { networkExportRequestSchema } from "@/schemas/network.schema";
import { getLiveNetwork } from "@/services/operational-views.service";
import type { NetworkExportRequest } from "@/types/network";

function csvCell(value: unknown) {
  const text = String(value ?? "");
  return `"${text.replaceAll('"', '""')}"`;
}

export async function POST(request: Request) {
  const auth = await authorizeApi("network.export", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const parsed = await parseJsonBody<NetworkExportRequest>(request, networkExportRequestSchema);
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId: getCorrelationId(request) });
  const network = await getLiveNetwork(auth.scope);
  const search = parsed.data.search?.toLowerCase();
  const rows = search
    ? network.paths.filter((path) => `${path.destination} ${path.processName} ${path.hostname ?? ""} ${path.userId ?? ""}`.toLowerCase().includes(search))
    : network.paths;
  const filename = `insideer-eye-network-${new Date().toISOString().replaceAll(":", "-")}.${parsed.data.format}`;
  if (parsed.data.format === "json") {
    return new Response(JSON.stringify({ generatedAt: network.generatedAt, reason: parsed.data.reason, rows }, null, 2), {
      headers: { "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="${filename}"`, "cache-control": "no-store" },
    });
  }
  const header = ["id", "observedAt", "hostname", "deviceId", "userId", "processName", "destination", "port", "severity", "approved"];
  const csv = [header.join(","), ...rows.map((row) => [row.id, row.observedAt, row.hostname, row.deviceId, row.userId, row.processName, row.destination, row.port, row.severity, row.approved].map(csvCell).join(","))].join("\r\n");
  return new Response(csv, {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${filename}"`, "cache-control": "no-store" },
  });
}
