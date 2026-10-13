import { authenticateCollector, ensureCollectorScope } from "@/lib/collectors/auth";
import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody, parseListQuery } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { getInsiderRiskRepository } from "@/repositories/insider-risk.repository.factory";
import { telemetryEventInputSchema } from "@/schemas/insider-risk.schema";
import { ingestTelemetryEvent } from "@/services/insider-risk/ingestion.service";
import type { NormalizedTelemetryEvent } from "@/types/insider-risk";

export async function POST(request: Request) {
  const collector = authenticateCollector(request);
  if (!collector.ok) return apiError(collector.message, collector.status);
  const parsed = await parseJsonBody<
    Omit<NormalizedTelemetryEvent, "ingestedAt">
  >(request, telemetryEventInputSchema);
  if (!parsed.ok) {
    return apiError(
      parsed.message,
      422,
      parsed.issues,
      "VALIDATION_FAILED",
      { correlationId: getCorrelationId(request), scope: collector.identity.scope },
    );
  }

  if (!ensureCollectorScope(collector.identity, parsed.data)) {
    return apiError(
      "Collector scope does not match the telemetry tenant boundary.",
      403,
      undefined,
      "ACCESS_DENIED",
      { correlationId: getCorrelationId(request), scope: collector.identity.scope },
    );
  }

  const result = await ingestTelemetryEvent(
    parsed.data,
    collector.identity.collectorId,
  );
  return apiOk(result, {
    source: "backend-core",
    scope: collector.identity.scope,
    correlationId: getCorrelationId(request),
  });
}

export async function GET(request: Request) {
  const auth = await authorizeApi("integrations.view", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const query = parseListQuery(request);
  if (!query.ok) {
    return apiError(query.message, 422, query.issues, "VALIDATION_FAILED", {
      correlationId: getCorrelationId(request),
      scope: auth.scope,
    });
  }
  const limit = Math.min(250, query.data.pageSize ?? 100);
  const events = await getInsiderRiskRepository().listTelemetryEvents(auth.scope, limit);
  return apiOk(events, {
    source: "backend-core",
    scope: auth.scope,
    correlationId: getCorrelationId(request),
  });
}
