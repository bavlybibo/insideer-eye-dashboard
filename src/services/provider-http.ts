import "server-only";

import type { ZodType } from "zod";

import { logEvent } from "@/lib/observability";

export class ProviderHttpError extends Error {
  constructor(
    message: string,
    public readonly provider: string,
    public readonly status: number,
    public readonly details?: unknown,
    public readonly correlationId?: string,
  ) {
    super(message);
    this.name = "ProviderHttpError";
  }
}

export type ProviderRequestOptions<T> = {
  provider: string;
  url: string;
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  token?: string;
  headers?: HeadersInit;
  timeoutMs?: number;
  retries?: number;
  maximumResponseBytes?: number;
  correlationId?: string;
  schema?: ZodType<T>;
};

function configuredProviderHosts() {
  return new Set(
    (process.env.INSIDEER_PROVIDER_ALLOWED_HOSTS ?? "")
      .split(",")
      .map((value: string) => value.trim().toLowerCase())
      .filter(Boolean),
  );
}

function safeProviderUrl(value: string, provider: string, correlationId: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ProviderHttpError(`${provider} API URL is invalid.`, provider, 0, undefined, correlationId);
  }
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new ProviderHttpError(`${provider} API URL must use HTTP or HTTPS.`, provider, 0, undefined, correlationId);
  }
  if (url.username || url.password) {
    throw new ProviderHttpError(`${provider} API URL must not contain embedded credentials.`, provider, 0, undefined, correlationId);
  }
  if (url.hash) {
    throw new ProviderHttpError(`${provider} API URL must not contain a fragment.`, provider, 0, undefined, correlationId);
  }

  if (process.env.NODE_ENV === "production") {
    if (url.protocol !== "https:") {
      throw new ProviderHttpError(`${provider} API URL must use HTTPS in production.`, provider, 0, undefined, correlationId);
    }
    const allowedHosts = configuredProviderHosts();
    if (!allowedHosts.size || !allowedHosts.has(url.hostname.toLowerCase())) {
      throw new ProviderHttpError(
        `${provider} API hostname is not present in INSIDEER_PROVIDER_ALLOWED_HOSTS.`,
        provider,
        0,
        undefined,
        correlationId,
      );
    }
  }

  return url.toString();
}

function delay(milliseconds: number) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function retryDelay(attempt: number) {
  const base = 250 * 2 ** (attempt - 1);
  return base + Math.floor(Math.random() * 100);
}

async function readJsonResponse(
  response: Response,
  provider: string,
  maximumResponseBytes: number,
  correlationId: string,
) {
  const declaredLength = Number(response.headers.get("content-length") ?? "0");
  if (declaredLength > maximumResponseBytes) {
    throw new ProviderHttpError(
      `${provider} response exceeds the configured size limit.`,
      provider,
      502,
      { maximumResponseBytes, declaredLength },
      correlationId,
    );
  }

  const text = await response.text();
  if (new TextEncoder().encode(text).byteLength > maximumResponseBytes) {
    throw new ProviderHttpError(
      `${provider} response exceeds the configured size limit.`,
      provider,
      502,
      { maximumResponseBytes },
      correlationId,
    );
  }
  if (!text) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new ProviderHttpError(
      `${provider} returned invalid JSON.`,
      provider,
      502,
      undefined,
      correlationId,
    );
  }
}

export async function providerRequest<T>(options: ProviderRequestOptions<T>): Promise<T> {
  const method = options.method ?? "GET";
  const attempts = Math.max(1, options.retries ?? (method === "GET" ? 2 : 1));
  const correlationId = options.correlationId ?? crypto.randomUUID();
  const url = safeProviderUrl(options.url, options.provider, correlationId);
  const maximumResponseBytes = options.maximumResponseBytes ?? 5 * 1024 * 1024;
  const startedAt = Date.now();

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort("provider-timeout"), options.timeoutMs ?? 10_000);
    try {
      const headers = new Headers(options.headers);
      headers.set("accept", "application/json");
      headers.set("x-correlation-id", correlationId);
      headers.set("x-insideer-provider", options.provider);
      if (options.body !== undefined) headers.set("content-type", "application/json");
      if (options.token) headers.set("authorization", `Bearer ${options.token}`);

      const response = await fetch(url, {
        method,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        cache: "no-store",
        headers,
        redirect: "error",
        signal: controller.signal,
      });

      if (!response.ok) {
        const details = await readJsonResponse(response, options.provider, maximumResponseBytes, correlationId).catch(() => undefined);
        if (method === "GET" && attempt < attempts && (response.status === 408 || response.status === 429 || response.status >= 500)) {
          await delay(retryDelay(attempt));
          continue;
        }
        throw new ProviderHttpError(
          `${options.provider} provider returned HTTP ${response.status}.`,
          options.provider,
          response.status,
          details,
          correlationId,
        );
      }

      if (response.status === 204) return undefined as T;
      const payload = await readJsonResponse(response, options.provider, maximumResponseBytes, correlationId);
      if (!options.schema) return payload as T;
      const parsed = options.schema.safeParse(payload);
      if (!parsed.success) {
        throw new ProviderHttpError(
          `${options.provider} response failed runtime contract validation.`,
          options.provider,
          502,
          parsed.error.issues,
          correlationId,
        );
      }

      logEvent("info", "provider.request.completed", {
        provider: options.provider,
        correlationId,
        operation: method,
        attempt,
        durationMs: Date.now() - startedAt,
        status: response.status,
      });
      return parsed.data;
    } catch (error) {
      if (error instanceof ProviderHttpError) {
        logEvent(error.status >= 500 || error.status === 0 ? "error" : "warn", "provider.request.failed", {
          provider: options.provider,
          correlationId,
          operation: method,
          attempt,
          durationMs: Date.now() - startedAt,
          status: error.status,
          error,
        });
        throw error;
      }
      const timedOut = controller.signal.aborted;
      if (method === "GET" && attempt < attempts) {
        await delay(retryDelay(attempt));
        continue;
      }
      const providerError = new ProviderHttpError(
        timedOut ? `${options.provider} provider timed out.` : `${options.provider} provider request failed.`,
        options.provider,
        timedOut ? 408 : 0,
        error,
        correlationId,
      );
      logEvent("error", "provider.request.failed", {
        provider: options.provider,
        correlationId,
        operation: method,
        attempt,
        durationMs: Date.now() - startedAt,
        error: providerError,
      });
      throw providerError;
    } finally {
      clearTimeout(timeout);
    }
  }

  throw new ProviderHttpError(`${options.provider} provider request failed.`, options.provider, 0, undefined, correlationId);
}
