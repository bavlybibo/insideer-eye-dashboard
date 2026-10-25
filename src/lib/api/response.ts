import { NextResponse } from "next/server";

import { API_VERSION } from "@/config/api-contracts";
import { DEFAULT_ENTITY_SCOPE } from "@/config/tenant-defaults";
import type {
  ApiEnvelope,
  ApiErrorCode,
  ApiErrorEnvelope,
  ApiMeta,
  ApiMutationResult,
  PaginationMeta,
} from "@/types/api";
import { scopeEntityGraph } from "@/lib/tenancy/scope-entity-graph";
import type { EntityScope } from "@/types/tenancy";


export type ApiResponseOptions = {
  source?: ApiMeta["source"];
  scope?: EntityScope;
  pagination?: PaginationMeta;
  correlationId?: string;
  requestId?: string;
  headers?: HeadersInit;
};

function createMeta(options: ApiResponseOptions = {}): ApiMeta {
  const timestamp = new Date().toISOString();
  return {
    requestId: options.requestId ?? crypto.randomUUID(),
    correlationId: options.correlationId ?? crypto.randomUUID(),
    timestamp,
    source: options.source ?? "backend-core",
    apiVersion: API_VERSION,
    scope: options.scope ?? DEFAULT_ENTITY_SCOPE,
    pagination: options.pagination,
  };
}

function responseHeaders(meta: ApiMeta, extra?: HeadersInit) {
  const headers = new Headers(extra);
  headers.set("x-request-id", meta.requestId);
  headers.set("x-correlation-id", meta.correlationId);
  headers.set("x-api-version", meta.apiVersion);
  headers.set("cache-control", "no-store");
  return headers;
}

export function apiOk<T>(
  data: T,
  sourceOrOptions: ApiMeta["source"] | ApiResponseOptions = {},
) {
  const options: ApiResponseOptions =
    typeof sourceOrOptions === "string"
      ? { source: sourceOrOptions }
      : sourceOrOptions;
  const meta = createMeta(options);
  const scopedData = scopeEntityGraph(data, meta.scope);
  return NextResponse.json<ApiEnvelope<T>>(
    { data: scopedData, meta },
    { headers: responseHeaders(meta, options.headers) },
  );
}

export function apiAccepted<T>(
  message: string,
  resource?: T,
  options: ApiResponseOptions = {},
) {
  const meta = createMeta({ source: "backend-core", ...options });
  const scopedResource = resource === undefined
    ? undefined
    : scopeEntityGraph(resource, meta.scope);
  return NextResponse.json<ApiMutationResult<T>>(
    {
      data: {
        accepted: true,
        operationId: crypto.randomUUID(),
        message,
        resource: scopedResource,
        auditReference: `audit_${crypto.randomUUID()}`,
      },
      meta,
    },
    { status: 202, headers: responseHeaders(meta, options.headers) },
  );
}

export function apiError(
  message: string,
  status = 400,
  details?: unknown,
  code: ApiErrorCode = status === 401
    ? "AUTH_REQUIRED"
    : status === 403
      ? "ACCESS_DENIED"
      : status === 404
        ? "RESOURCE_NOT_FOUND"
        : status === 422
          ? "VALIDATION_FAILED"
          : "UNKNOWN_ERROR",
  options: ApiResponseOptions = {},
) {
  const meta = createMeta({ source: "backend-core", ...options });
  const body: ApiErrorEnvelope = {
    error: { code, message, details },
    meta,
  };
  return NextResponse.json(body, {
    status,
    headers: responseHeaders(meta, options.headers),
  });
}
