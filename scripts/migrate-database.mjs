import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import postgres from "postgres";
import { selectDeployableMigrations } from "../database/migration-selection.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const schemaHead = JSON.parse(await readFile(join(root, "database", "schema-head.json"), "utf8"));
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("DATABASE_URL is required.");
  process.exit(1);
}

const sql = postgres(databaseUrl, {
  max: 1,
  ssl: process.env.DATABASE_SSL === "verify-full" ? "verify-full" : process.env.DATABASE_SSL === "require" ? "require" : false,
});

let migrationLockAcquired = false;
try {
  const directory = join(root, "database", "migrations");
  const files = selectDeployableMigrations((await readdir(directory))
    .filter((name) => name.endsWith(".sql"))
    .sort(), schemaHead);
  if (files.length !== schemaHead.migrationCount || files.at(-1) !== schemaHead.latestMigration) {
    throw new Error(`Migration authority mismatch: expected ${schemaHead.migrationCount} files ending at ${schemaHead.latestMigration}.`);
  }

  await sql`select pg_advisory_lock(hashtext('insideer-eye-schema-migrations-v1'))`;
  migrationLockAcquired = true;

  await sql`
    create table if not exists schema_migrations (
      filename text primary key,
      applied_at timestamptz not null default now()
    )
  `;

  for (const filename of files) {
    const existing = await sql`
      select filename from schema_migrations where filename = ${filename}
    `;
    if (existing.length) {
      console.log(`skip ${filename}`);
      continue;
    }

    const source = await readFile(join(directory, filename), "utf8");
    await sql.begin(async (transaction) => {
      await transaction.unsafe(source);
      await transaction`
        insert into schema_migrations (filename) values (${filename})
      `;
    });
    console.log(`applied ${filename}`);
  }
} finally {
  if (migrationLockAcquired) {
    await sql`select pg_advisory_unlock(hashtext('insideer-eye-schema-migrations-v1'))`;
  }
  await sql.end();
}
