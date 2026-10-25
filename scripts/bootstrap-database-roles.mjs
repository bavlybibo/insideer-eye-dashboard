import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import postgres from "postgres";

const root = fileURLToPath(new URL("../", import.meta.url));
const databaseUrl = process.env.DATABASE_URL;
const operation = process.argv[2];

if (!databaseUrl) {
  console.error("DATABASE_URL is required.");
  process.exit(1);
}

if (!new Set(["create", "grant"]).has(operation)) {
  console.error("Usage: node scripts/bootstrap-database-roles.mjs <create|grant>");
  process.exit(1);
}

const sql = postgres(databaseUrl, {
  max: 1,
  ssl: process.env.DATABASE_SSL === "verify-full" ? "verify-full" : process.env.DATABASE_SSL === "require" ? "require" : false,
});

try {
  if (operation === "create") {
    const runtimePassword = process.env.DATABASE_RUNTIME_PASSWORD;
    const schedulerPassword = process.env.DATABASE_SCHEDULER_PASSWORD;
    if (!runtimePassword || !schedulerPassword) {
      throw new Error("DATABASE_RUNTIME_PASSWORD and DATABASE_SCHEDULER_PASSWORD are required for role bootstrap.");
    }

    await sql.begin(async (transaction) => {
      await transaction`select pg_advisory_xact_lock(hashtext('insideer-eye-role-bootstrap-v1'))`;
      await transaction`select set_config('insideer.bootstrap_runtime_password', ${runtimePassword}, true)`;
      await transaction`select set_config('insideer.bootstrap_scheduler_password', ${schedulerPassword}, true)`;
      await transaction.unsafe(`
        do $insideer$
        begin
          if not exists (select 1 from pg_roles where rolname = 'insideer_runtime') then
            execute format(
              'create role insideer_runtime login nosuperuser nocreatedb nocreaterole inherit noreplication nobypassrls password %L',
              current_setting('insideer.bootstrap_runtime_password')
            );
          else
            execute format(
              'alter role insideer_runtime with login nosuperuser nocreatedb nocreaterole inherit noreplication nobypassrls password %L',
              current_setting('insideer.bootstrap_runtime_password')
            );
          end if;

          if not exists (select 1 from pg_roles where rolname = 'insideer_scheduler') then
            execute format(
              'create role insideer_scheduler login nosuperuser nocreatedb nocreaterole noinherit noreplication bypassrls password %L',
              current_setting('insideer.bootstrap_scheduler_password')
            );
          else
            execute format(
              'alter role insideer_scheduler with login nosuperuser nocreatedb nocreaterole noinherit noreplication bypassrls password %L',
              current_setting('insideer.bootstrap_scheduler_password')
            );
          end if;
        end
        $insideer$;
      `);
    });
    console.log(JSON.stringify({ event: "database.roles_bootstrapped", status: "ok" }));
  } else {
    await sql.begin(async (transaction) => {
      await transaction`select pg_advisory_xact_lock(hashtext('insideer-eye-role-grants-v1'))`;
      for (const filename of ["runtime-role-grants.sql", "scheduler-role-grants.sql"]) {
        const source = await readFile(join(root, "database", filename), "utf8");
        await transaction.unsafe(source);
      }
    });
    console.log(JSON.stringify({ event: "database.role_grants_applied", status: "ok" }));
  }
} finally {
  await sql.end();
}
