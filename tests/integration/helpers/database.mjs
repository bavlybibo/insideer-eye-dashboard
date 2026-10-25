import postgres from "postgres";

export function requireTestDatabaseUrl() {
  const value = process.env.TEST_DATABASE_RUNTIME_URL?.trim();
  if (!value) throw new Error("TEST_DATABASE_RUNTIME_URL is required for integration tests.");
  const parsed = new URL(value);
  const database = decodeURIComponent(parsed.pathname.replace(/^\//u, ""));
  if (!database || !database.toLowerCase().includes("test")) {
    throw new Error(`Refusing integration tests against database '${database || "<missing>"}'. The database name must contain 'test'.`);
  }
  return value;
}

export function openTestDatabase() {
  return postgres(requireTestDatabaseUrl(), {
    max: 3,
    ssl: process.env.TEST_DATABASE_SSL === "require" ? "require" : false,
    idle_timeout: 5,
    connect_timeout: 5,
  });
}

export const scopeA = { tenantId: "r9_tenant_a", organizationId: "r9_org_a", environmentId: "r9_env" };
export const scopeB = { tenantId: "r9_tenant_b", organizationId: "r9_org_b", environmentId: "r9_env" };

export async function withScope(sql, scope, work) {
  return sql.begin(async (tx) => {
    await tx`select set_config('app.tenant_id', ${scope.tenantId}, true)`;
    await tx`select set_config('app.organization_id', ${scope.organizationId}, true)`;
    await tx`select set_config('app.environment_id', ${scope.environmentId}, true)`;
    return work(tx);
  });
}

export function openSchedulerTestDatabase() {
  const value = process.env.TEST_DATABASE_SCHEDULER_URL?.trim();
  if (!value) throw new Error("TEST_DATABASE_SCHEDULER_URL is required for scheduler-role integration tests.");
  const parsed = new URL(value);
  const database = decodeURIComponent(parsed.pathname.replace(/^\//u, ""));
  if (!database || !database.toLowerCase().includes("test")) {
    throw new Error(`Refusing scheduler integration tests against database '${database || "<missing>"}'. The database name must contain 'test'.`);
  }
  return postgres(value, { max: 2, ssl: process.env.TEST_DATABASE_SSL === "require" ? "require" : false, idle_timeout: 5, connect_timeout: 5 });
}
