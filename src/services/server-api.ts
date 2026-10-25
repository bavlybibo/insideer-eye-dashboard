import "server-only";

import { headers } from "next/headers";
import type { ZodType } from "zod";

import { API_VERSION } from "@/config/api-contracts";
import { getRuntimeEnvironment } from "@/config/runtime";
import { logEvent } from "@/lib/observability";
import { ApiError } from "@/services/http-client";
import type { ApiRequestOptions } from "@/services/http-client";

function validateOrigin(value: string) {
  const url = new URL(value);
  if (!["http:", "https:"].includes(url.protocol)) {
    throw new Error("INTERNAL_API_ORIGIN must use HTTP or HTTPS.");
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error("INTERNAL_API_ORIGIN must not contain credentials, query parameters, or fragments.");
  }
  return url.origin;
}

function getOrigin(requestHeaders: Pick<Headers, "get">) {
  const runtime = getRuntimeEnvironment();
  if (runtime.INTERNAL_API_ORIGIN) return validateOrigin(runtime.INTERNAL_API_ORIGIN);
  if (runtime.NODE_ENV === "production") {
    throw new Error("INTERNAL_API_ORIGIN is required in production.");
  }

  const host = requestHeaders.get("host");
  const protocol = host?.includes("localhost") || host?.startsWith("127.0.0.1") ? "http" : "https";
  return host ? `${protocol}://${host}` : "http://localhost:3000";
}

export async function serverApiRequest<T>(
  path: string,
  init: RequestInit = {},
  options: Pick<ApiRequestOptions<T>, "schema" | "timeoutMs" | "correlationId" | "apiVersion"> = {},
): Promise<T> {
  const requestHeaders = await headers();
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 15_000);
  const correlationId = options.correlationId ?? requestHeaders.get("x-correlation-id") ?? crypto.randomUUID();
  const startedAt = Date.now();

  try {
    const outgoingHeaders = new Headers(init.headers);
    outgoingHeaders.set("Accept", "application/json");
    if (init.body && !outgoingHeaders.has("Content-Type")) {
      outgoingHeaders.set("Content-Type", "application/json");
    }
    outgoingHeaders.set("cookie", requestHeaders.get("cookie") ?? "");
    outgoingHeaders.set("x-correlation-id", correlationId);
    outgoingHeaders.set("x-api-version", options.apiVersion ?? API_VERSION);
    const environmentId = requestHeaders.get("x-environment-id");
    if (environmentId) outgoingHeaders.set("x-environment-id", environmentId);

    const response = await fetch(`${getOrigin(requestHeaders)}${normalizedPath}`, {
      ...init,
      cache: "no-store",
      redirect: "error",
      signal: controller.signal,
      headers: outgoingHeaders,
    });

    if (!response.ok) {
      let details: unknown;
      try {
        details = await response.json();
      } catch {
        details = undefined;
      }
      throw new ApiError(
        `Internal API request failed with status ${response.status}`,
        response.status,
        "UNKNOWN_ERROR",
        details,
        response.headers.get("x-correlation-id") ?? correlationId,
      );
    }

    if (response.status === 204) return undefined as T;
    const payload: unknown = await response.json();
    if (!options.schema) return payload as T;
    const parsed = (options.schema as ZodType<T>).safeParse(payload);
    if (!parsed.success) {
      throw new ApiError(
        "Internal API response failed runtime contract validation.",
        502,
        "VALIDATION_FAILED",
        parsed.error.issues,
        response.headers.get("x-correlation-id") ?? correlationId,
      );
    }
    return parsed.data;
  } catch (error) {
    logEvent("error", "internal-api.request.failed", {
      correlationId,
      operation: init.method ?? "GET",
      path: normalizedPath,
      durationMs: Date.now() - startedAt,
      error,
    });
    if (error instanceof ApiError) throw error;
    throw new ApiError(
      controller.signal.aborted
        ? "The internal API request timed out."
        : "The internal API request could not be completed.",
      controller.signal.aborted ? 408 : 0,
      controller.signal.aborted ? "REQUEST_TIMEOUT" : "UNKNOWN_ERROR",
      error,
      correlationId,
    );
  } finally {
    clearTimeout(timeout);
  }
}
