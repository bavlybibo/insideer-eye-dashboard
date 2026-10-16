import type { EntityScope } from "@/types/tenancy";

export type ApiErrorCode =
  | "AUTH_REQUIRED"
  | "STEP_UP_REQUIRED"
  | "ACCESS_DENIED"
  | "VALIDATION_FAILED"
  | "RESOURCE_NOT_FOUND"
  | "VERSION_CONFLICT"
  | "IDEMPOTENCY_CONFLICT"
  | "PERMISSION_DENIED"
  | "PROVIDER_UNAVAILABLE"
  | "REQUEST_ALREADY_EXISTS"
  | "PAYLOAD_TOO_LARGE"
  | "RATE_LIMITED"
  | "ACTION_REQUIRES_APPROVAL"
  | "EXTERNAL_SERVICE_UNAVAILABLE"
  | "AGENT_OFFLINE"
  | "POLICY_CONFLICT"
  | "STATE_CONFLICT"
  | "REQUEST_TIMEOUT"
  | "AUTHENTICATION_FAILED"
  | "AGENT_NOT_FOUND"
  | "ENROLLMENT_NOT_FOUND"
  | "ENROLLMENT_EXPIRED"
  | "ENROLLMENT_ALREADY_USED"
  | "AGENT_CREDENTIAL_INVALID"
  | "AGENT_CREDENTIAL_EXPIRED"
  | "AGENT_CREDENTIAL_REVOKED"
  | "SCOPE_MISMATCH"
  | "DUPLICATE_EVENT"
  | "BATCH_LIMIT_EXCEEDED"
  | "COMMAND_NOT_FOUND"
  | "COMMAND_EXPIRED"
  | "INVALID_COMMAND_TRANSITION"
  | "COMMAND_VERSION_CONFLICT"
  | "POLICY_NOT_FOUND"
  | "INTERNAL_ERROR"
  | "UNKNOWN_ERROR";

export type PaginationMeta = {
  page?: number;
  pageSize?: number;
  total?: number;
  cursor?: string;
  nextCursor?: string;
};

export type ApiMeta = {
  requestId: string;
  correlationId: string;
  timestamp: string;
  source: "backend-core" | "external-service";
  apiVersion: string;
  scope: EntityScope;
  pagination?: PaginationMeta;
};

export type ApiErrorPayload = {
  code: ApiErrorCode;
  message: string;
  details?: unknown;
};

export type ApiEnvelope<T> = {
  data: T;
  meta: ApiMeta;
  error?: never;
};

export type ApiErrorEnvelope = {
  data?: never;
  meta: ApiMeta;
  error: ApiErrorPayload;
};

export type ApiResponse<T> = ApiEnvelope<T> | ApiErrorEnvelope;

export type ApiMutationResult<T = unknown> = ApiEnvelope<{
  accepted: boolean;
  operationId: string;
  message: string;
  resource?: T;
  auditReference?: string;
}>;

export type SortDirection = "asc" | "desc";

export type ListQuery = {
  search?: string;
  filter?: Record<string, string | string[]>;
  sort?: string;
  direction?: SortDirection;
  page?: number;
  pageSize?: number;
  cursor?: string;
  timeRange?: string;
  environmentId?: string;
  fields?: string[];
  include?: string[];
};

export type RequestPolicy = {
  timeoutMs?: number;
  retry?: {
    attempts: number;
    baseDelayMs: number;
  };
  idempotencyKey?: string;
  correlationId?: string;
  apiVersion?: string;
};
