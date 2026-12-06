import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));

export function validateBootstrapPasswords(passwords) {
  const values = [passwords.runtimePassword, passwords.schedulerPassword, passwords.providerAdminPassword];
  if (values.some((value) => typeof value !== "string" || value.trim().length === 0)) {
    throw new Error(
      "DATABASE_RUNTIME_PASSWORD, DATABASE_SCHEDULER_PASSWORD and DATABASE_PROVIDER_ADMIN_PASSWORD are required for role bootstrap.",
    );
  }
  if (new Set(values).size !== values.length) throw new Error("Database roles require distinct passwords.");
}

class BootstrapBoundaryError extends Error {
  constructor(gate) {
    super(gate);
    this.gate = gate;
  }
}

async function verifyRoleAttributes(transaction) {
  const roles = await transaction.unsafe(
    "select rolname, rolcanlogin, rolsuper, rolcreatedb, rolcreaterole, rolinherit, rolreplication, rolbypassrls from pg_roles where rolname in ('insideer_runtime','insideer_scheduler','insideer_provider_admin')",
  );
  const expected = {
    insideer_runtime: { rolinherit: true, rolbypassrls: false },
    insideer_scheduler: { rolinherit: false, rolbypassrls: true },
    insideer_provider_admin: { rolinherit: true, rolbypassrls: false },
  };
  if (!Array.isArray(roles) || roles.length !== 3 || new Set(roles.map((role) => role.rolname)).size !== 3) {
    throw new BootstrapBoundaryError("ROLE_ROSTER_CONTRACT");
  }
  for (const role of roles) {
    const attributes = expected[role.rolname];
    if (
      !attributes ||
      role.rolcanlogin !== true ||
      role.rolsuper !== false ||
      role.rolcreatedb !== false ||
      role.rolcreaterole !== false ||
      role.rolreplication !== false ||
      role.rolinherit !== attributes.rolinherit ||
      role.rolbypassrls !== attributes.rolbypassrls
    ) {
      throw new BootstrapBoundaryError("ROLE_ATTRIBUTE_CONTRACT");
    }
  }
}

function requireZeroPrivilegeCount(rows, field, gate) {
  if (!Array.isArray(rows) || rows.length !== 1 || typeof rows[0][field] !== "number" || rows[0][field] !== 0) {
    throw new BootstrapBoundaryError(gate);
  }
}

async function verifyGrantBoundaries(transaction) {
  await verifyRoleAttributes(transaction);
  const unexpected = await transaction.unsafe(
    "select count(*)::int as scheduler_unexpected from information_schema.role_table_grants where grantee='insideer_scheduler' and (table_schema <> 'public' or table_name not in ('detection_rule_schedule_index','remediation_provider_queue_index','integration_schedule_index','hunting_schedule_index','telemetry_processing_recovery_index','remediation_provider_identities','remediation_provider_identity_events','behavior_schedule_index'))",
  );
  requireZeroPrivilegeCount(unexpected, "scheduler_unexpected", "SCHEDULER_UNEXPECTED_TABLE_PRIVILEGES");
  const overprivileged = await transaction.unsafe(
    "select count(*)::int as scheduler_overprivileged from information_schema.role_table_grants where grantee='insideer_scheduler' and table_name in ('detection_rule_schedule_index','remediation_provider_queue_index','integration_schedule_index','hunting_schedule_index','telemetry_processing_recovery_index','behavior_schedule_index') and privilege_type not in ('SELECT','UPDATE')",
  );
  requireZeroPrivilegeCount(overprivileged, "scheduler_overprivileged", "SCHEDULER_ROUTING_OVERPRIVILEGED");
}

export function bootstrapFailure(error) {
  const failure = {
    event: "database.role_bootstrap_failed",
    status: "failed",
    sqlstate: /^[0-9A-Z]{5}$/u.test(error?.code ?? "") ? error.code : null,
  };
  if (error instanceof BootstrapBoundaryError) failure.gate = error.gate;
  return failure;
}

export async function bootstrapDatabaseRoles(
  sql,
  operation,
  passwords = {},
  readGrant = (filename) => readFile(join(root, "database", filename), "utf8"),
) {
  if (!new Set(["create", "grant"]).has(operation))
    throw new Error("Role bootstrap operation must be create or grant.");
  if (operation === "create") {
    validateBootstrapPasswords(passwords);
    await sql.begin(async (transaction) => {
      await transaction`select pg_advisory_xact_lock(hashtext('insideer-eye-role-bootstrap-v1'))`;
      await transaction`select set_config('insideer.bootstrap_runtime_password', ${passwords.runtimePassword}, true)`;
      await transaction`select set_config('insideer.bootstrap_scheduler_password', ${passwords.schedulerPassword}, true)`;
      await transaction`select set_config('insideer.bootstrap_provider_admin_password', ${passwords.providerAdminPassword}, true)`;
      await transaction.unsafe(`
        do $insideer$
        begin
          if not exists (select 1 from pg_roles where rolname = 'insideer_runtime') then
            execute format('create role insideer_runtime login nosuperuser nocreatedb nocreaterole inherit noreplication nobypassrls password %L', current_setting('insideer.bootstrap_runtime_password'));
          else
            execute format('alter role insideer_runtime with login nosuperuser nocreatedb nocreaterole inherit noreplication nobypassrls password %L', current_setting('insideer.bootstrap_runtime_password'));
          end if;
          if not exists (select 1 from pg_roles where rolname = 'insideer_scheduler') then
            execute format('create role insideer_scheduler login nosuperuser nocreatedb nocreaterole noinherit noreplication bypassrls password %L', current_setting('insideer.bootstrap_scheduler_password'));
          else
            execute format('alter role insideer_scheduler with login nosuperuser nocreatedb nocreaterole noinherit noreplication bypassrls password %L', current_setting('insideer.bootstrap_scheduler_password'));
          end if;
          if not exists (select 1 from pg_roles where rolname = 'insideer_provider_admin') then
            execute format('create role insideer_provider_admin login nosuperuser nocreatedb nocreaterole inherit noreplication nobypassrls password %L', current_setting('insideer.bootstrap_provider_admin_password'));
          else
            execute format('alter role insideer_provider_admin with login nosuperuser nocreatedb nocreaterole inherit noreplication nobypassrls password %L', current_setting('insideer.bootstrap_provider_admin_password'));
          end if;
        end
        $insideer$;
      `);
      await verifyRoleAttributes(transaction);
    });
    return { event: "database.roles_bootstrapped", status: "ok" };
  }
  await sql.begin(async (transaction) => {
    await transaction`select pg_advisory_xact_lock(hashtext('insideer-eye-role-grants-v1'))`;
    for (const filename of ["runtime-role-grants.sql", "scheduler-role-grants.sql", "provider-admin-role-grants.sql"]) {
      await transaction.unsafe(await readGrant(filename));
    }
    await verifyGrantBoundaries(transaction);
  });
  return { event: "database.role_grants_applied", status: "ok" };
}

async function main() {
  let sql;
  try {
    const operation = process.argv[2];
    if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
    if (!new Set(["create", "grant"]).has(operation))
      throw new Error("Usage: bootstrap-database-roles.mjs <create|grant>");
    const passwords = {
      runtimePassword: process.env.DATABASE_RUNTIME_PASSWORD,
      schedulerPassword: process.env.DATABASE_SCHEDULER_PASSWORD,
      providerAdminPassword: process.env.DATABASE_PROVIDER_ADMIN_PASSWORD,
    };
    if (operation === "create") validateBootstrapPasswords(passwords);
    const { default: postgres } = await import("postgres");
    sql = postgres(process.env.DATABASE_URL, {
      max: 1,
      ssl:
        process.env.DATABASE_SSL === "verify-full"
          ? "verify-full"
          : process.env.DATABASE_SSL === "require"
            ? "require"
            : false,
    });
    console.log(JSON.stringify(await bootstrapDatabaseRoles(sql, operation, passwords)));
  } catch (error) {
    console.error(JSON.stringify(bootstrapFailure(error)));
    process.exitCode = 1;
  } finally {
    await sql?.end({ timeout: 5 });
  }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
