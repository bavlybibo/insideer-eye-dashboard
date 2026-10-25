import "server-only";

import postgres, { type Sql } from "postgres";

let client: Sql | null = null;
let schedulerClient: Sql | null = null;
let readClient: Sql | null = null;
let providerAdminClient: Sql | null = null;

function integerEnvironment(name: string, fallback: number, minimum: number, maximum: number) {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isInteger(value) || value < minimum || value > maximum) return fallback;
  return value;
}

function poolMaximum(name: "DATABASE_POOL_MAX" | "DATABASE_READ_POOL_MAX") {
  const requested = integerEnvironment(name, name === "DATABASE_POOL_MAX" ? 10 : 5, 1, 200);
  const instances = integerEnvironment("PLATFORM_INSTANCE_COUNT", 1, 1, 1000);
  const budget = integerEnvironment("DATABASE_POOL_BUDGET", 50, 1, 10000);
  return Math.max(1, Math.min(requested, Math.floor(budget / instances) || 1));
}

function createClient(databaseUrl: string, poolName: "DATABASE_POOL_MAX" | "DATABASE_READ_POOL_MAX") {
  const statementTimeoutMs = integerEnvironment("DATABASE_STATEMENT_TIMEOUT_MS", 15_000, 100, 300_000);
  const lockTimeoutMs = integerEnvironment("DATABASE_LOCK_TIMEOUT_MS", 5_000, 100, 60_000);
  const idleTransactionTimeoutMs = integerEnvironment("DATABASE_IDLE_TRANSACTION_TIMEOUT_MS", 30_000, 1_000, 600_000);
  const maxLifetimeSeconds = integerEnvironment("DATABASE_CONNECTION_LIFETIME_SECONDS", 1_800, 60, 86_400);
  return postgres(databaseUrl, {
    max: poolMaximum(poolName),
    idle_timeout: integerEnvironment("DATABASE_IDLE_CONNECTION_TIMEOUT_SECONDS", 20, 1, 600),
    connect_timeout: integerEnvironment("DATABASE_CONNECT_TIMEOUT_SECONDS", 10, 1, 120),
    max_lifetime: maxLifetimeSeconds,
    ssl: process.env.DATABASE_SSL === "verify-full" ? "verify-full" : process.env.DATABASE_SSL === "require" ? "require" : false,
    connection: {
      statement_timeout: statementTimeoutMs,
      lock_timeout: lockTimeoutMs,
      idle_in_transaction_session_timeout: idleTransactionTimeoutMs,
      application_name: `insideer-eye:${process.env.PLATFORM_INSTANCE_ID?.trim() || "unidentified"}`,
    },
    transform: { undefined: null },
  });
}

export function getPostgresClient() {
  if (client) return client;
  const runtimeUrl = process.env.DATABASE_RUNTIME_URL?.trim();
  const developmentFallback = process.env.NODE_ENV === "production" ? undefined : process.env.DATABASE_URL?.trim();
  const databaseUrl = runtimeUrl || developmentFallback;
  if (!databaseUrl) {
    throw new Error("DATABASE_RUNTIME_URL is required for PostgreSQL runtime persistence.");
  }
  client = createClient(databaseUrl, "DATABASE_POOL_MAX");
  return client;
}

export function getPostgresReadClient() {
  if (readClient) return readClient;
  const databaseUrl = process.env.DATABASE_READ_URL?.trim();
  if (!databaseUrl) throw new Error("DATABASE_READ_URL is required for replica-backed reads.");
  readClient = createClient(databaseUrl, "DATABASE_READ_POOL_MAX");
  return readClient;
}

/**
 * Dedicated routing-only connection. The database role may bypass RLS but receives privileges only
 * on minimal scheduler/queue indexes. It must never be used for customer-content tables.
 */
export function getPostgresSchedulerClient() {
  if (schedulerClient) return schedulerClient;
  const databaseUrl = process.env.DATABASE_SCHEDULER_URL?.trim();
  if (!databaseUrl) throw new Error("DATABASE_SCHEDULER_URL is required for cross-scope scheduler routing.");
  schedulerClient = createClient(databaseUrl, "DATABASE_POOL_MAX");
  return schedulerClient;
}
/**
 * Dedicated provider-identity administration connection. This role is RLS-bound and receives
 * access only to provider identity lifecycle/audit tables; it must not be the database owner.
 */
export function getPostgresProviderAdminClient() {
  if (providerAdminClient) return providerAdminClient;
  const databaseUrl = process.env.DATABASE_PROVIDER_ADMIN_URL?.trim();
  if (!databaseUrl)
    throw new Error(
      "DATABASE_PROVIDER_ADMIN_URL is required for remediation provider credential lifecycle administration.",
    );
  providerAdminClient = createClient(databaseUrl, "DATABASE_POOL_MAX");
  return providerAdminClient;
}
