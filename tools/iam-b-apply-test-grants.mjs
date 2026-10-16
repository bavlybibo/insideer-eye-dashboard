import { readFile } from "node:fs/promises";

import postgres from "postgres";

const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl) throw new Error("DATABASE_URL is required for IAM-B qualification grants.");
const parsed = new URL(databaseUrl);
const database = decodeURIComponent(parsed.pathname.replace(/^\//u, ""));
if (!/^[a-z0-9_]+$/u.test(database) || !database.includes("test")) {
  throw new Error(`Refusing IAM-B qualification grants against database '${database}'.`);
}

const sql = postgres(databaseUrl, {
  max: 1,
  ssl: process.env.DATABASE_SSL === "require" ? "require" : false,
});

try {
  const source = (await readFile(new URL("../database/runtime-role-grants.sql", import.meta.url), "utf8")).replace(
    "grant connect on database insideer_eye to insideer_runtime;",
    `grant connect on database ${database} to insideer_runtime;`,
  );
  await sql.unsafe(source);

  const [runtime] = await sql`
    select rolname,rolsuper,rolbypassrls from pg_roles where rolname='insideer_runtime'
  `;
  if (!runtime || runtime.rolsuper || runtime.rolbypassrls) {
    throw new Error("insideer_runtime must exist with NOSUPERUSER and NOBYPASSRLS.");
  }
  const [scheduler] = await sql`
    select bool_or(
      has_table_privilege('insideer_scheduler',format('%I.%I',schemaname,tablename),'SELECT,INSERT,UPDATE,DELETE')
    ) as has_iam_content_access
    from pg_tables where schemaname='public' and tablename like 'iam_%'
  `;
  if (scheduler?.has_iam_content_access) {
    throw new Error("insideer_scheduler unexpectedly has IAM table content privileges.");
  }
  console.log(
    JSON.stringify(
      {
        state: "IAM_B_TEST_GRANTS_READY",
        database,
        runtimeRole: { name: runtime.rolname, superuser: runtime.rolsuper, bypassRls: runtime.rolbypassrls },
        schedulerIamContentAccess: false,
      },
      null,
      2,
    ),
  );
} finally {
  await sql.end();
}
