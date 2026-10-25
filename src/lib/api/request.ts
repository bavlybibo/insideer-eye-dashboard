import { type ZodIssue, type ZodType } from "zod";

import { readBoundedBody, readBoundedJson } from "@/lib/api/bounded-body";

import { listQuerySchema } from "@/schemas/common.schema";
import type { ListQuery } from "@/types/api";

export type ParsedRequest<T> =
  | { ok: true; data: T }
  | { ok: false; message: string; issues?: ZodIssue[] };

export function parseRouteParams<T>(
  params: unknown,
  schema: ZodType<T>,
): ParsedRequest<T> {
  const result = schema.safeParse(params);
  if (!result.success) {
    return {
      ok: false,
      message: "Route parameter validation failed.",
      issues: result.error.issues,
    };
  }
  return { ok: true, data: result.data };
}

export async function readBinaryBody(
  request: Request,
  maximumBytes: number,
): Promise<ParsedRequest<Uint8Array>> {
  return readBoundedBody(request, maximumBytes);
}

export const DEFAULT_JSON_BODY_MAXIMUM_BYTES = 1024 * 1024;

export async function readJsonBody(
  request: Request,
  maximumBytes = DEFAULT_JSON_BODY_MAXIMUM_BYTES,
): Promise<ParsedRequest<unknown>> {
  return readBoundedJson(request, maximumBytes);
}

export async function parseJsonBody<T>(
  request: Request,
  schema: ZodType<T>,
  options: { maximumBytes?: number } = {},
): Promise<ParsedRequest<T>> {
  const parsedBody = await readJsonBody(request, options.maximumBytes ?? DEFAULT_JSON_BODY_MAXIMUM_BYTES);
  if (!parsedBody.ok) return parsedBody;

  const result = schema.safeParse(parsedBody.data);
  if (!result.success) {
    return {
      ok: false,
      message: "Request validation failed.",
      issues: result.error.issues,
    };
  }
  return { ok: true, data: result.data };
}

function collectValues(searchParams: URLSearchParams, key: string) {
  return searchParams
    .getAll(key)
    .flatMap((value) => value.split(","))
    .map((value) => value.trim())
    .filter(Boolean);
}

export function parseListQuery(request: Request): ParsedRequest<ListQuery> {
  const url = new URL(request.url);
  const raw: Record<string, unknown> = {};

  for (const key of ["search", "sort", "direction", "page", "pageSize", "cursor", "timeRange", "environmentId"] as const) {
    const value = url.searchParams.get(key);
    if (value !== null) raw[key] = value;
  }

  const fields = collectValues(url.searchParams, "fields");
  const include = collectValues(url.searchParams, "include");
  if (fields.length) raw.fields = fields;
  if (include.length) raw.include = include;

  const filter: Record<string, string | string[]> = {};
  for (const [key, value] of url.searchParams.entries()) {
    if (!key.startsWith("filter[")) continue;
    const filterKey = key.slice(7, -1);
    if (!filterKey) continue;
    const values = value.split(",").map((item) => item.trim()).filter(Boolean);
    filter[filterKey] = values.length > 1 ? values : (values[0] ?? "");
  }
  if (Object.keys(filter).length) raw.filter = filter;

  const result = listQuerySchema.safeParse(raw);
  if (!result.success) {
    return {
      ok: false,
      message: "List query validation failed.",
      issues: result.error.issues,
    };
  }

  return { ok: true, data: result.data };
}

export function getCorrelationId(request: Request) {
  return request.headers.get("x-correlation-id") ?? crypto.randomUUID();
}

export function getRequestId(request: Request) {
  return request.headers.get("x-request-id") ?? crypto.randomUUID();
}

export function getIdempotencyKey(request: Request) {
  return request.headers.get("idempotency-key") ?? undefined;
}
