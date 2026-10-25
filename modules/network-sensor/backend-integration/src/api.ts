/**
 * PROPOSED producer + consumer API handlers (handoff §17).
 *
 * Framework-free request handlers: each takes a validated-ish request and
 * returns { status, body }. Wiring into Next.js routes (a patch, NOT an
 * in-place replacement) is proposed separately. Errors use the closed
 * ten-code set; a success envelope is never returned for an unpersisted
 * authoritative record.
 */

import {
  type EntityScopeV1,
  type NetworkObservationEnvelopeV1,
  type ObservationDispositionV1,
} from "./contracts.ts";
import { ValidationError, validateEnvelope, assertScopeMatch } from "./validation.ts";
import type { NetworkRepository } from "./repository.ts";

export type ApiResponse = { status: number; body: unknown };

function errorResponse(error: unknown): ApiResponse {
  if (error instanceof ValidationError) {
    const status =
      error.code === "SCOPE_MISMATCH" || error.code === "PERMISSION_DENIED"
        ? 403
        : error.code === "AUTHENTICATION_FAILED"
          ? 401
          : error.code === "RATE_LIMITED"
            ? 429
            : 400;
    return { status, body: { error: { code: error.code, message: error.message } } };
  }
  return {
    status: 500,
    body: { error: { code: "RETRYABLE_STORAGE_FAILURE", message: String(error instanceof Error ? error.message : error) } },
  };
}

function requireScope(scope: EntityScopeV1 | undefined): EntityScopeV1 {
  if (!scope) throw new ValidationError("AUTHENTICATION_FAILED", "authenticated scope is required");
  return scope;
}

/** POST /api/network/v1/sensors/register */
export function handleSensorRegister(
  repository: NetworkRepository,
  request: {
    authenticatedScope?: EntityScopeV1;
    sensorId: string;
    providerId: string;
    capabilities: string[];
    zeekVersion?: string;
    sensorVersion?: string;
  },
): Promise<ApiResponse> {
  return (async () => {
    const scope = requireScope(request.authenticatedScope);
    await repository.registerSensor({
      scope,
      sensorId: request.sensorId,
      providerId: request.providerId,
      capabilities: request.capabilities,
      zeekVersion: request.zeekVersion,
      sensorVersion: request.sensorVersion,
    });
    return { status: 201, body: { sensorId: request.sensorId, scope, registered: true } };
  })().catch(errorResponse);
}

/** POST /api/network/v1/sensors/{sensorId}/heartbeat */
export function handleSensorHeartbeat(
  repository: NetworkRepository,
  request: {
    authenticatedScope?: EntityScopeV1;
    sensorId: string;
    runtimeState: string;
    queueDepth: number;
    droppedRecords: number;
  },
): Promise<ApiResponse> {
  return (async () => {
    const scope = requireScope(request.authenticatedScope);
    await repository.recordHeartbeat({
      scope,
      sensorId: request.sensorId,
      runtimeState: request.runtimeState,
      queueDepth: request.queueDepth,
      droppedRecords: request.droppedRecords,
    });
    return { status: 200, body: { sensorId: request.sensorId, acknowledged: true } };
  })().catch(errorResponse);
}

/** POST /api/network/v1/observations/batch — per-item dispositions. */
export async function handleObservationsBatch(
  repository: NetworkRepository,
  request: {
    authenticatedScope?: EntityScopeV1;
    body: unknown;
  },
): Promise<ApiResponse> {
  try {
    const scope = requireScope(request.authenticatedScope);
    const envelope: NetworkObservationEnvelopeV1 = validateEnvelope(request.body);
    if (envelope.sensorId.length < 8) {
      throw new ValidationError("MALFORMED", "envelope.sensorId is too short");
    }
    assertScopeMatch(scope, envelope.scope);
    const { dispositions } = await repository.ingestBatch({
      scope,
      sensorId: envelope.sensorId,
      batchId: envelope.batchId,
      records: envelope.observations,
    });
    const counts = { accepted: 0, duplicate: 0, retryable_failure: 0, permanent_rejection: 0 } as Record<string, number>;
    for (const disposition of dispositions) {
      counts[disposition.disposition] = (counts[disposition.disposition] ?? 0) + 1;
    }
    return {
      status: 200,
      body: {
        batchId: envelope.batchId,
        dispositions,
        counts,
      },
    };
  } catch (error) {
    return errorResponse(error);
  }
}

/** GET /api/network/summary */
export async function handleSummary(
  repository: NetworkRepository,
  request: { authenticatedScope?: EntityScopeV1 },
): Promise<ApiResponse> {
  try {
    const scope = requireScope(request.authenticatedScope);
    const summary = await repository.summary(scope);
    return { status: 200, body: { scope, ...summary, generatedAt: new Date().toISOString() } };
  } catch (error) {
    return errorResponse(error);
  }
}

/** GET /api/network/connections | /api/network/events — paginated lists. */
export async function handleListObservations(
  repository: NetworkRepository,
  request: {
    authenticatedScope?: EntityScopeV1;
    recordType?: "flow" | "dns" | "tls" | "detection";
    sensorId?: string;
    from?: string;
    to?: string;
    domain?: string;
    page?: string;
    pageSize?: string;
  },
): Promise<ApiResponse> {
  try {
    const scope = requireScope(request.authenticatedScope);
    const page = Number.parseInt(request.page ?? "1", 10);
    const pageSize = Number.parseInt(request.pageSize ?? "50", 10);
    if (Number.isNaN(page) || Number.isNaN(pageSize)) {
      throw new ValidationError("MALFORMED", "page and pageSize must be integers");
    }
    const result = await repository.listObservations({
      scope,
      recordType: request.recordType,
      sensorId: request.sensorId,
      from: request.from,
      to: request.to,
      domain: request.domain,
      page,
      pageSize,
    });
    return {
      status: 200,
      body: {
        scope,
        items: result.items,
        pagination: {
          page,
          pageSize,
          total: result.total,
          nextPage: result.nextPage,
        },
        // Provider/freshness truth: list items carry their own truthState,
        // provenance, and quality; the response never strengthens labels.
      },
    };
  } catch (error) {
    return errorResponse(error);
  }
}

export type { ObservationDispositionV1 };
