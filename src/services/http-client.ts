import type { ZodType } from "zod";

import { API_VERSION } from "@/config/api-contracts";
import { safeStorageGet } from "@/lib/browser-storage";
import { apiErrorEnvelopeSchema } from "@/schemas/common.schema";
import type { ApiErrorCode, RequestPolicy } from "@/types/api";

const configuredBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, "");
const API_BASE_URL = configuredBaseUrl ?? "";
const DEFAULT_TIMEOUT_MS = 15_000;
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code: ApiErrorCode = "UNKNOWN_ERROR",
    public readonly details?: unknown,
    public readonly correlationId?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export type ApiRequestOptions<T> = RequestPolicy & {
  schema?: ZodType<T>;
};

function sleep(milliseconds: number) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function createSignal(externalSignal: AbortSignal | null | undefined, timeoutMs: number) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort("request-timeout"), timeoutMs);
  const abortFromExternal = () => controller.abort(externalSignal?.reason);
  externalSignal?.addEventListener("abort", abortFromExternal, { once: true });

  return {
    signal: controller.signal,
    cleanup() {
      clearTimeout(timeoutId);
      externalSignal?.removeEventListener("abort", abortFromExternal);
    },
  };
}

function getEnvironmentContext() {
  if (typeof window === "undefined") return undefined;
  return safeStorageGet(window.sessionStorage, "insideer-eye.environment-id") ?? undefined;
}

function shouldRetry(method: string, status: number, attempt: number, attempts: number) {
  if (!SAFE_METHODS.has(method) || attempt >= attempts) return false;
  return status === 408 || status === 429 || status >= 500;
}

async function readApiError(response: Response) {
  let details: unknown;
  try {
    details = await response.json();
  } catch {
    return new ApiError(
      `API request failed with status ${response.status}`,
      response.status,
      "UNKNOWN_ERROR",
      undefined,
      response.headers.get("x-correlation-id") ?? undefined,
    );
  }

  const parsed = apiErrorEnvelopeSchema.safeParse(details);
  if (parsed.success) {
    return new ApiError(
      parsed.data.error.message,
      response.status,
      parsed.data.error.code,
      parsed.data.error.details,
      parsed.data.meta.correlationId,
    );
  }

  return new ApiError(
    `API request failed with status ${response.status}`,
    response.status,
    "UNKNOWN_ERROR",
    details,
    response.headers.get("x-correlation-id") ?? undefined,
  );
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
  options: ApiRequestOptions<T> = {},
): Promise<T> {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const method = (init.method ?? "GET").toUpperCase();
  const attempts = SAFE_METHODS.has(method) ? (options.retry?.attempts ?? 1) : 1;
  const baseDelayMs = options.retry?.baseDelayMs ?? 250;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const timeout = createSignal(init.signal, options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    try {
      const headers = new Headers(init.headers);
      headers.set("Accept", "application/json");
      if (init.body && !headers.has("Content-Type")) {
        headers.set("Content-Type", "application/json");
      }
      headers.set("x-api-version", options.apiVersion ?? API_VERSION);
      headers.set("x-correlation-id", options.correlationId ?? crypto.randomUUID());
      const environmentId = getEnvironmentContext();
      if (environmentId && !headers.has("x-environment-id")) headers.set("x-environment-id", environmentId);
      if (options.idempotencyKey) headers.set("idempotency-key", options.idempotencyKey);

      const response = await fetch(`${API_BASE_URL}${normalizedPath}`, {
        ...init,
        signal: timeout.signal,
        credentials: "include",
        headers,
      });

      if (!response.ok) {
        if (shouldRetry(method, response.status, attempt, attempts)) {
          await sleep(baseDelayMs * 2 ** (attempt - 1));
          continue;
        }
        throw await readApiError(response);
      }

      if (response.status === 204) return undefined as T;
      const payload: unknown = await response.json();
      if (!options.schema) return payload as T;

      const parsed = options.schema.safeParse(payload);
      if (!parsed.success) {
        throw new ApiError(
          "The API returned a response that does not match its runtime contract.",
          502,
          "VALIDATION_FAILED",
          parsed.error.issues,
          response.headers.get("x-correlation-id") ?? undefined,
        );
      }
      return parsed.data;
    } catch (error) {
      if (error instanceof ApiError) throw error;
      const timedOut = timeout.signal.aborted && timeout.signal.reason === "request-timeout";
      if (attempt < attempts && SAFE_METHODS.has(method)) {
        await sleep(baseDelayMs * 2 ** (attempt - 1));
        continue;
      }
      throw new ApiError(
        timedOut ? "The API request timed out." : "The API request could not be completed.",
        timedOut ? 408 : 0,
        timedOut ? "REQUEST_TIMEOUT" : "UNKNOWN_ERROR",
        error,
        options.correlationId,
      );
    } finally {
      timeout.cleanup();
    }
  }

  throw new ApiError("The API request failed after all retries.", 0);
}
