import "server-only";

import { z } from "zod";

const blankToUndefined = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((value) =>
    typeof value === "string" && value.trim() === "" ? undefined : value, schema.optional());

const runtimeEnvironmentSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_ORIGIN: blankToUndefined(z.string().url()),
  INTERNAL_API_ORIGIN: blankToUndefined(z.string().url()),
  INSIDEER_ALLOWED_ORIGINS: blankToUndefined(z.string()),
  INSIDEER_PROVIDER_ALLOWED_HOSTS: blankToUndefined(z.string()),
  PLATFORM_SCHEDULER_TOKEN: blankToUndefined(z.string().min(24)),
  GA_HARNESS_TOKEN: blankToUndefined(z.string().min(24)),
  DETECTION_EFFICACY_HARNESS_TOKEN: blankToUndefined(z.string().min(24)),
  TRUST_PROXY: z.enum(["true", "false"]).default("false"),
  TRUST_PROXY_NETWORK_BOUNDARY: blankToUndefined(z.enum(["enforced"])),
  TRUST_PROXY_SHARED_SECRET: blankToUndefined(z.string().min(32)),
  TRUST_PROXY_PREVIOUS_SHARED_SECRET: blankToUndefined(z.string().min(32)),
  TRUST_PROXY_PREVIOUS_SECRET_EXPIRES_AT: blankToUndefined(z.string().min(20)),
  PERSISTENCE_MODE: blankToUndefined(z.enum(["development", "postgres"])),
  DATABASE_RUNTIME_URL: blankToUndefined(z.string().min(1)),
  DATABASE_SCHEDULER_URL: blankToUndefined(z.string().min(1)),
  DATABASE_READ_URL: blankToUndefined(z.string().min(1)),
  DATABASE_RLS_MODE: blankToUndefined(z.enum(["enforced-all"])),
  DEPLOYMENT_TOPOLOGY: blankToUndefined(z.enum(["single-node", "external-ha"])),
  PLATFORM_INSTANCE_ID: blankToUndefined(z.string().min(1).max(128)),
  SESSION_COOKIE_SECURE: blankToUndefined(z.enum(["true", "false"])),
});

export type RuntimeEnvironment = z.infer<typeof runtimeEnvironmentSchema>;

let cached: RuntimeEnvironment | undefined;

export function getRuntimeEnvironment(): RuntimeEnvironment {
  if (cached) return cached;
  const parsed = runtimeEnvironmentSchema.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(`Runtime environment validation failed: ${parsed.error.message}`);
  }

  const value = parsed.data;
  if (value.NODE_ENV === "production") {
    const missing: string[] = [];
    if (!value.APP_ORIGIN) missing.push("APP_ORIGIN");
    if (!value.INTERNAL_API_ORIGIN) missing.push("INTERNAL_API_ORIGIN");
    if (!value.DATABASE_RUNTIME_URL) missing.push("DATABASE_RUNTIME_URL");
    if (!value.DATABASE_SCHEDULER_URL) missing.push("DATABASE_SCHEDULER_URL");
    if (!value.PLATFORM_INSTANCE_ID) missing.push("PLATFORM_INSTANCE_ID");
    if (value.TRUST_PROXY === "true" && !value.TRUST_PROXY_SHARED_SECRET) missing.push("TRUST_PROXY_SHARED_SECRET");
    if (value.TRUST_PROXY === "true" && value.TRUST_PROXY_NETWORK_BOUNDARY !== "enforced") missing.push("TRUST_PROXY_NETWORK_BOUNDARY=enforced");
    if (value.TRUST_PROXY_PREVIOUS_SHARED_SECRET) {
      const expiry = value.TRUST_PROXY_PREVIOUS_SECRET_EXPIRES_AT
        ? Date.parse(value.TRUST_PROXY_PREVIOUS_SECRET_EXPIRES_AT)
        : Number.NaN;
      if (!Number.isFinite(expiry)) missing.push("valid TRUST_PROXY_PREVIOUS_SECRET_EXPIRES_AT");
    } else if (value.TRUST_PROXY_PREVIOUS_SECRET_EXPIRES_AT) {
      missing.push("TRUST_PROXY_PREVIOUS_SHARED_SECRET for rotation overlap");
    }
    if (value.DEPLOYMENT_TOPOLOGY === "external-ha" && !value.DATABASE_READ_URL) missing.push("DATABASE_READ_URL");
    if (value.DATABASE_RLS_MODE !== "enforced-all") missing.push("DATABASE_RLS_MODE=enforced-all");
    if (value.PERSISTENCE_MODE !== "postgres") missing.push("PERSISTENCE_MODE=postgres");
    if (process.env.DATABASE_URL?.trim()) missing.push("remove DATABASE_URL owner credential from runtime");
    if (missing.length) {
      throw new Error(`Production runtime configuration is incomplete: ${missing.join(", ")}.`);
    }
  }

  cached = value;
  return value;
}

export function resetRuntimeEnvironmentForTests() {
  cached = undefined;
}
