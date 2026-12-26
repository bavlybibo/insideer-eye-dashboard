import { z, type ZodType } from "zod";

export const routeEntityIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._:-]*$/, "Invalid resource identifier.");

export const entityScopeSchema = z.object({
  tenantId: z.string().min(1),
  organizationId: z.string().min(1),
  environmentId: z.string().min(1),
  workspaceId: z.string().min(1).optional(),
  siteId: z.string().min(1).optional(),
});

export const paginationMetaSchema = z.object({
  page: z.number().int().positive().optional(),
  pageSize: z.number().int().positive().max(500).optional(),
  total: z.number().int().nonnegative().optional(),
  cursor: z.string().optional(),
  nextCursor: z.string().optional(),
});

export const apiErrorCodeSchema = z.enum([
  "AUTH_REQUIRED",
  "ACCESS_DENIED",
  "VALIDATION_FAILED",
  "RESOURCE_NOT_FOUND",
  "VERSION_CONFLICT",
  "IDEMPOTENCY_CONFLICT",
  "PERMISSION_DENIED",
  "PROVIDER_UNAVAILABLE",
  "REQUEST_ALREADY_EXISTS",
  "PAYLOAD_TOO_LARGE",
  "RATE_LIMITED",
  "ACTION_REQUIRES_APPROVAL",
  "EXTERNAL_SERVICE_UNAVAILABLE",
  "AGENT_OFFLINE",
  "POLICY_CONFLICT",
  "STATE_CONFLICT",
  "REQUEST_TIMEOUT",
  "AUTHENTICATION_FAILED",
  "AGENT_NOT_FOUND",
  "ENROLLMENT_NOT_FOUND",
  "ENROLLMENT_EXPIRED",
  "ENROLLMENT_ALREADY_USED",
  "AGENT_CREDENTIAL_INVALID",
  "AGENT_CREDENTIAL_EXPIRED",
  "AGENT_CREDENTIAL_REVOKED",
  "SCOPE_MISMATCH",
  "DUPLICATE_EVENT",
  "BATCH_LIMIT_EXCEEDED",
  "COMMAND_NOT_FOUND",
  "COMMAND_EXPIRED",
  "INVALID_COMMAND_TRANSITION",
  "COMMAND_VERSION_CONFLICT",
  "POLICY_NOT_FOUND",
  "INTERNAL_ERROR",
  "UNKNOWN_ERROR",
]);

export const apiMetaSchema = z.object({
  requestId: z.string().min(1),
  correlationId: z.string().min(1),
  timestamp: z.string().min(1),
  source: z.enum(["backend-core", "external-service"]),
  apiVersion: z.string().min(1),
  scope: entityScopeSchema,
  pagination: paginationMetaSchema.optional(),
});

export const apiErrorPayloadSchema = z.object({
  code: apiErrorCodeSchema,
  message: z.string().min(1),
  details: z.unknown().optional(),
});

export function apiEnvelopeSchema<T extends ZodType>(dataSchema: T) {
  return z.object({
    data: dataSchema,
    meta: apiMetaSchema,
    error: z.never().optional(),
  });
}

export function apiMutationEnvelopeSchema<T extends ZodType>(resourceSchema: T) {
  return apiEnvelopeSchema(
    z.object({
      accepted: z.boolean(),
      operationId: z.string().min(1),
      message: z.string().min(1),
      resource: resourceSchema.optional(),
      auditReference: z.string().min(1).optional(),
    }),
  );
}

export const apiErrorEnvelopeSchema = z.object({
  data: z.never().optional(),
  meta: apiMetaSchema,
  error: apiErrorPayloadSchema,
});

export const listQuerySchema = z.object({
  search: z.string().trim().max(200).optional(),
  sort: z.string().trim().max(100).optional(),
  direction: z.enum(["asc", "desc"]).optional(),
  page: z.coerce.number().int().positive().max(100000).optional(),
  pageSize: z.coerce.number().int().positive().max(500).optional(),
  cursor: z.string().max(1000).optional(),
  timeRange: z.string().trim().max(100).optional(),
  environmentId: routeEntityIdSchema.optional(),
  fields: z.array(z.string()).optional(),
  include: z.array(z.string()).optional(),
  filter: z.record(z.string(), z.union([z.string(), z.array(z.string())])).optional(),
});

export const versionedResourceSchema = z.object({
  revision: z.number().int().positive(),
  updatedAt: z.string().min(1),
  updatedBy: z.string().min(1),
  etag: z.string().optional(),
});
