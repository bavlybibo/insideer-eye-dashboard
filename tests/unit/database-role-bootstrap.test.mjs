import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { bootstrapDatabaseRoles, bootstrapFailure } from "../../scripts/bootstrap-database-roles.mjs";

const passwords = {
  runtimePassword: "synthetic-runtime-only",
  schedulerPassword: "synthetic-scheduler-only",
  providerAdminPassword: "synthetic-provider-only",
};
function recordingSql() {
  const calls = [];
  const transaction = async (strings, ...values) => {
    calls.push({ text: strings.join("?"), values });
  };
  transaction.unsafe = async (text) => {
    calls.push({ text, unsafe: true });
  };
  const sql = {
    begin: async (callback) => {
      calls.push({ begin: true });
      try {
        const value = await callback(transaction);
        calls.push({ commit: true });
        return value;
      } catch (error) {
        calls.push({ rollback: true });
        throw error;
      }
    },
  };
  return { calls, sql };
}
test("fresh bootstrap creates all three exact restricted role contracts with parameterized secrets", async () => {
  const { calls, sql } = recordingSql();
  assert.equal((await bootstrapDatabaseRoles(sql, "create", passwords)).status, "ok");
  const block = calls.find((call) => call.unsafe).text;
  for (const [role, inherit, rls] of [
    ["insideer_runtime", "inherit", "nobypassrls"],
    ["insideer_scheduler", "noinherit", "bypassrls"],
    ["insideer_provider_admin", "inherit", "nobypassrls"],
  ]) {
    assert(
      block.includes(
        "create role " + role + " login nosuperuser nocreatedb nocreaterole " + inherit + " noreplication " + rls,
      ),
    );
    assert(
      block.includes(
        "alter role " + role + " with login nosuperuser nocreatedb nocreaterole " + inherit + " noreplication " + rls,
      ),
    );
  }
  for (const password of Object.values(passwords)) assert(!block.includes(password));
  assert.equal(calls.filter((call) => call.values?.length === 1).length, 3);
  assert.equal(calls.filter((call) => call.commit).length, 1);
});
for (const field of Object.keys(passwords))
  test("missing " + field + " fails before a SQL transaction", async () => {
    const { calls, sql } = recordingSql();
    await assert.rejects(bootstrapDatabaseRoles(sql, "create", { ...passwords, [field]: "" }));
    assert.deepEqual(calls, []);
  });
test("reused cross-role password fails before SQL", async () => {
  const { calls, sql } = recordingSql();
  await assert.rejects(
    bootstrapDatabaseRoles(sql, "create", { ...passwords, providerAdminPassword: passwords.runtimePassword }),
  );
  assert.deepEqual(calls, []);
});
test("grant uses exactly the three reviewed files and six provider-admin statements", async () => {
  const { calls, sql } = recordingSql(),
    files = [];
  await bootstrapDatabaseRoles(sql, "grant", {}, async (filename) => {
    files.push(filename);
    return readFile(new URL("../../database/" + filename, import.meta.url), "utf8");
  });
  assert.deepEqual(files, ["runtime-role-grants.sql", "scheduler-role-grants.sql", "provider-admin-role-grants.sql"]);
  const provider = calls.filter((call) => call.unsafe).at(-1).text;
  const lines = provider
    .replace(/--[^\n]*/gu, "")
    .split(";")
    .map((line) => line.trim())
    .filter(Boolean);
  assert.equal(lines.length, 6);
  assert(
    lines.includes("grant select, insert on table remediation_provider_identity_events to insideer_provider_admin"),
  );
  assert(
    lines.includes("revoke update, delete on table remediation_provider_identity_events from insideer_provider_admin"),
  );
  assert(!provider.includes("with grant option"));
});
test("grant source failure aborts the existing transaction boundary", async () => {
  const { calls, sql } = recordingSql();
  await assert.rejects(
    bootstrapDatabaseRoles(sql, "grant", {}, async () => {
      throw new Error("synthetic source unavailable");
    }),
  );
  assert.equal(calls.filter((call) => call.commit).length, 0);
  assert.equal(calls.filter((call) => call.rollback).length, 1);
});
test("invalid operation never reaches SQL", async () => {
  const { calls, sql } = recordingSql();
  await assert.rejects(bootstrapDatabaseRoles(sql, "delete", passwords));
  assert.deepEqual(calls, []);
});
test("failure serialization excludes password, URL, SQL and parameters", () => {
  const secret = "synthetic-secret-never-print";
  const error = Object.assign(new Error(secret), {
    code: "28P01",
    query: secret,
    parameters: [secret],
    connection: "postgres://" + secret,
  });
  assert.deepEqual(bootstrapFailure(error), {
    event: "database.role_bootstrap_failed",
    status: "failed",
    sqlstate: "28P01",
  });
  assert(!JSON.stringify(bootstrapFailure(error)).includes(secret));
});

test("Compose and Windows setup delegate to the canonical provider-admin bootstrap without persisting its password", async () => {
  const compose = await readFile(new URL("../../docker-compose.yml", import.meta.url), "utf8"),
    setup = await readFile(new URL("../../SETUP-LIVE.ps1", import.meta.url), "utf8");
  assert(compose.includes("DATABASE_PROVIDER_ADMIN_PASSWORD: \${DATABASE_PROVIDER_ADMIN_PASSWORD:?"));
  assert(setup.includes("docker compose run --rm --no-deps grant-roles"));
  assert(!setup.includes("CREATE ROLE insideer_runtime"));
  assert(!setup.includes("DATABASE_PROVIDER_ADMIN_PASSWORD=$"));
});
