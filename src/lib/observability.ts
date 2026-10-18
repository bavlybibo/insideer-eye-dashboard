import "server-only";

export type LogLevel = "debug" | "info" | "warn" | "error";
export type LogContext = Record<string, unknown> & {
  correlationId?: string;
  requestId?: string;
  provider?: string;
  operation?: string;
};

const REDACTED_KEYS = /authorization|cookie|password|secret|token|api[-_]?key/i;

function sanitize(value: unknown, depth = 0): unknown {
  if (depth > 5) return "[depth-limit]";
  if (value instanceof Error) {
    return {
      name: value.name.slice(0, 120),
      message: value.message.slice(0, 2_048),
      stack: process.env.NODE_ENV === "development" ? value.stack?.slice(0, 8_192) : undefined,
    };
  }
  if (Array.isArray(value)) return value.slice(0, 50).map((item) => sanitize(item, depth + 1));
  if (typeof value === "string") return value.slice(0, 2_048);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).slice(0, 50).map(([key, item]) => [
      key,
      REDACTED_KEYS.test(key) ? "[redacted]" : sanitize(item, depth + 1),
    ]),
  );
}

export function logEvent(level: LogLevel, event: string, context: LogContext = {}) {
  const safeContext = sanitize(context) as Record<string, unknown>;
  const payload = JSON.stringify({
    timestamp: new Date().toISOString(),
    level,
    event,
    service: "insideer-eye",
    ...safeContext,
  });
  const output = level === "error" ? console.error : level === "warn" ? console.warn : console.info;
  output(payload);
}
