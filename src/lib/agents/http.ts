import "server-only";

import { apiError } from "@/lib/api/response";
import { AgentControlPlaneError, normalizeRepositoryError } from "@/services/agent-control-plane.service";
import type { ApiErrorCode } from "@/types/api";
import type { EntityScope } from "@/types/tenancy";

export function agentApiError(
  cause: unknown,
  context: { scope?: EntityScope; correlationId: string; requestId?: string; headers?: HeadersInit },
) {
  try {
    normalizeRepositoryError(cause);
  } catch (normalized) {
    if (normalized instanceof AgentControlPlaneError) {
      return apiError(
        normalized.message,
        normalized.status,
        normalized.details,
        normalized.code as ApiErrorCode,
        context,
      );
    }
  }
  return apiError("Agent Control Plane request failed.", 500, undefined, "INTERNAL_ERROR", context);
}

export function agentAuthError(
  auth: { status: number; code: string; message: string },
  correlationId: string,
  requestId?: string,
) {
  return apiError(auth.message, auth.status, undefined, auth.code as ApiErrorCode, {
    correlationId,
    requestId,
  });
}
