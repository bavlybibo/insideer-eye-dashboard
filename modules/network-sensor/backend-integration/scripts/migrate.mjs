#!/usr/bin/env node
/**
 * Applies backend-integration/migrations/*.sql to the disposable test
 * database (DATABASE_URL). PROPOSED migrations are NEVER applied to a
 * production instance by this script; it refuses non-local hosts as a guard.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

const here = dirname(fileURLToPath(import.meta.url));
const databaseUrl = process.env.DATABASE_URL ?? "";
if (!databaseUrl) {
  console.log("DATABASE_URL not set; skipping migration (integration tests will skip).");
  process.exit(0);
}
const guarded = /localhost|127\.0\.0\.1|::1|docker\.internal|^postgres:\/\/test:test@/i;
if (!guarded.test(new URL(databaseUrl).hostname)) {
  console.error(`Refusing to migrate non-local host ${new URL(databaseUrl).hostname}.`);
  process.exit(1);
}

const sql = postgres(databaseUrl, { max: 1 });
const migrations = readdirSync(join(here, "../migrations"))
  .filter((name) => name.endsWith(".sql"))
  .sort();
for (const name of migrations) {
  const text = readFileSync(join(here, "../migrations", name), "utf8");
  try {
    await sql.unsafe(text);
    console.log(`applied ${name}`);
  } catch (error) {
    if (String(error.message ?? error).includes("already exists")) {
      console.log(`already applied ${name}`);
    } else {
      throw error;
    }
  }
}
await sql.end({ timeout: 1 });
