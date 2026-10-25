import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId } from "@/lib/api/request";
import { apiError } from "@/lib/api/response";
import {
  generateSocExport,
  type SocExportFormat,
  type SocExportResource,
} from "@/services/soc/export.service";

const resources = new Set<SocExportResource>([
  "fleet",
  "detections",
  "audit",
  "hunts",
  "slo",
]);
const formats = new Set<SocExportFormat>(["csv", "json"]);

export async function GET(request: Request) {
  const auth = await authorizeApi("hunting.export", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) {
    return apiError(
      auth.message,
      auth.status,
      undefined,
      auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED",
      { correlationId },
    );
  }
  const url = new URL(request.url);
  const resource = url.searchParams.get("resource") as SocExportResource | null;
  const format = (url.searchParams.get("format") ?? "csv") as SocExportFormat;
  if (!resource || !resources.has(resource) || !formats.has(format)) {
    return apiError(
      "resource must be fleet, detections, audit, hunts or slo; format must be csv or json.",
      422,
      undefined,
      "VALIDATION_FAILED",
      { scope: auth.scope, correlationId },
    );
  }
  const exported = await generateSocExport({
    scope: auth.scope,
    actorId: auth.user.id,
    resource,
    format,
    correlationId,
  });
  return new Response(exported.body, {
    status: 200,
    headers: {
      "content-type": exported.contentType,
      "content-disposition": `attachment; filename="${exported.filename}"`,
      "x-content-sha256": exported.sha256,
      "x-export-row-count": String(exported.rowCount),
      "x-correlation-id": correlationId,
      "cache-control": "no-store",
    },
  });
}
