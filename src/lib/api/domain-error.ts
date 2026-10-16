import { apiError } from "@/lib/api/response";
import { RepositoryError } from "@/repositories/repository-error";
import type { ApiResponseOptions } from "@/lib/api/response";
import type { ApiErrorCode } from "@/types/api";

const statusByCode: Record<RepositoryError["code"], number> = {
  VERSION_CONFLICT: 409,
  IDEMPOTENCY_CONFLICT: 409,
  REQUEST_ALREADY_EXISTS: 409,
  VALIDATION_ERROR: 422,
  PERMISSION_DENIED: 403,
  PROVIDER_UNAVAILABLE: 503,
  RESOURCE_NOT_FOUND: 404,
  AGENT_NOT_FOUND: 404,
};

const apiCodeByCode: Record<RepositoryError["code"], ApiErrorCode> = {
  VERSION_CONFLICT: "VERSION_CONFLICT",
  IDEMPOTENCY_CONFLICT: "IDEMPOTENCY_CONFLICT",
  REQUEST_ALREADY_EXISTS: "REQUEST_ALREADY_EXISTS",
  VALIDATION_ERROR: "VALIDATION_FAILED",
  PERMISSION_DENIED: "PERMISSION_DENIED",
  PROVIDER_UNAVAILABLE: "PROVIDER_UNAVAILABLE",
  RESOURCE_NOT_FOUND: "RESOURCE_NOT_FOUND",
  AGENT_NOT_FOUND: "AGENT_NOT_FOUND",
};

export function repositoryErrorResponse(error: unknown, options: ApiResponseOptions = {}) {
  if (error instanceof RepositoryError) {
    return apiError(error.message, statusByCode[error.code], error.details, apiCodeByCode[error.code], options);
  }
  return apiError(
    "The persistent control-plane repository could not complete the operation.",
    503,
    error instanceof Error ? { message: error.message } : undefined,
    "PROVIDER_UNAVAILABLE",
    options,
  );
}
