import { authenticateCollector } from "@/lib/collectors/auth";
import { getCorrelationId, parseJsonBody, parseRouteParams } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { RepositoryError } from "@/repositories/repository-error";
import {
  providerResultSchema,
  responseActionRouteParamsSchema,
} from "@/schemas/insider-risk.schema";
import { recordProviderResult } from "@/services/insider-risk/response.service";

type ProviderBody = {
  state: "acknowledged" | "executed" | "failed";
  commandId: string;
  result: string;
  failureReason?: string;
  evidence?: {
    title: string;
    summary: string;
    integrityHash: string;
    observedAt: string;
  };
  version: number;
};

export async function POST(
  request: Request,
  { params }: { params: Promise<{ actionId: string }> },
) {
  const collector = authenticateCollector(request);
  if (!collector.ok) return apiError(collector.message, collector.status);
  const route = parseRouteParams<{ actionId: string }>(await params, responseActionRouteParamsSchema);
  if (!route.ok) return apiError(route.message, 422, route.issues, "VALIDATION_FAILED");
  const body = await parseJsonBody<ProviderBody>(request, providerResultSchema);
  if (!body.ok) return apiError(body.message, 422, body.issues, "VALIDATION_FAILED");

  try {
    const action = await recordProviderResult({
      scope: collector.identity.scope,
      actionId: route.data.actionId,
      state: body.data.state,
      commandId: body.data.commandId,
      result: body.data.result,
      failureReason: body.data.failureReason,
      evidence: body.data.evidence,
      expectedVersion: body.data.version,
      providerId: collector.identity.collectorId,
      correlationId: getCorrelationId(request),
    });
    return apiOk(action, {
      source: "backend-core",
      scope: collector.identity.scope,
      correlationId: getCorrelationId(request),
    });
  } catch (error) {
    const conflict = error instanceof RepositoryError && error.code === "VERSION_CONFLICT";
    return apiError(
      error instanceof Error ? error.message : "Provider result could not be recorded.",
      conflict ? 409 : 422,
      error instanceof RepositoryError ? error.details : undefined,
      conflict ? "VERSION_CONFLICT" : "VALIDATION_FAILED",
      { scope: collector.identity.scope, correlationId: getCorrelationId(request) },
    );
  }
}
