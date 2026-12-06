import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { bootstrapDatabaseRoles, bootstrapFailure } from "../../scripts/bootstrap-database-roles.mjs";

const passwords = {
  runtimePassword: "synthetic-runtime-only",
  schedulerPassword: "synthetic-scheduler-only",
  providerAdminPassword: "synthetic-provider-only",
};
function expectedRoleRows() {
  return [
    { rolname: "insideer_runtime", rolinherit: true, rolbypassrls: false },
    { rolname: "insideer_scheduler", rolinherit: false, rolbypassrls: true },
    { rolname: "insideer_provider_admin", rolinherit: true, rolbypassrls: false },
  ].map((role) => ({
    rolcanlogin: true,
    rolsuper: false,
    rolcreatedb: false,
    rolcreaterole: false,
    rolreplication: false,
    ...role,
  }));
}
function recordingSql(options = {}) {
  const calls = [];
  const transaction = async (strings, ...values) => {
    calls.push({ text: strings.join("?"), values });
  };
  transaction.unsafe = async (text) => {
    calls.push({ text, unsafe: true });
    if (text.startsWith("select rolname,")) {
      if (options.readbackError) throw options.readbackError;
      return structuredClone(options.roles ?? expectedRoleRows());
    }
    if (text.includes("as scheduler_unexpected")) return [{ scheduler_unexpected: options.unexpected ?? 0 }];
    if (text.includes("as scheduler_overprivileged"))
      return [{ scheduler_overprivileged: options.overprivileged ?? 0 }];
    return [];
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
  const provider = calls.find(
    (call) => call.unsafe && call.text.includes("grant connect on database insideer_eye to insideer_provider_admin"),
  ).text;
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

for (const operation of ["create", "grant"]) {
  for (const roleName of ["insideer_runtime", "insideer_scheduler", "insideer_provider_admin"]) {
    test(operation + " rolls back on wrong native attributes for " + roleName, async () => {
      const roles = expectedRoleRows();
      roles.find((role) => role.rolname === roleName).rolsuper = true;
      const { calls, sql } = recordingSql({ roles });
      await assert.rejects(bootstrapDatabaseRoles(sql, operation, passwords), (error) => {
        assert.equal(bootstrapFailure(error).gate, "ROLE_ATTRIBUTE_CONTRACT");
        return true;
      });
      assert.equal(calls.filter((call) => call.commit).length, 0);
      assert.equal(calls.filter((call) => call.rollback).length, 1);
    });
  }
}
for (const [name, options, gate] of [
  ["unexpected scheduler table", { unexpected: 1 }, "SCHEDULER_UNEXPECTED_TABLE_PRIVILEGES"],
  ["scheduler INSERT/DELETE routing privilege", { overprivileged: 1 }, "SCHEDULER_ROUTING_OVERPRIVILEGED"],
  ["string zero cannot conceal a malformed native count", { unexpected: "0" }, "SCHEDULER_UNEXPECTED_TABLE_PRIVILEGES"],
  ["missing role", { roles: expectedRoleRows().slice(0, 2) }, "ROLE_ROSTER_CONTRACT"],
  [
    "duplicate role",
    { roles: [expectedRoleRows()[0], expectedRoleRows()[0], expectedRoleRows()[2]] },
    "ROLE_ROSTER_CONTRACT",
  ],
]) {
  test("grant fails closed and rolls back for " + name, async () => {
    const { calls, sql } = recordingSql(options);
    await assert.rejects(bootstrapDatabaseRoles(sql, "grant"), (error) => {
      assert.equal(bootstrapFailure(error).gate, gate);
      return true;
    });
    assert.equal(calls.filter((call) => call.commit).length, 0);
    assert.equal(calls.filter((call) => call.rollback).length, 1);
  });
}
test("grant read-back SQL failure aborts before COMMIT and retains safe SQLSTATE", async () => {
  const { calls, sql } = recordingSql({
    readbackError: Object.assign(new Error("synthetic-private-detail"), { code: "42501" }),
  });
  await assert.rejects(bootstrapDatabaseRoles(sql, "grant"), (error) => {
    assert.deepEqual(bootstrapFailure(error), {
      event: "database.role_bootstrap_failed",
      status: "failed",
      sqlstate: "42501",
    });
    return true;
  });
  assert.equal(calls.filter((call) => call.commit).length, 0);
  assert.equal(calls.filter((call) => call.rollback).length, 1);
});
test("role read-back requires actual booleans and exact scheduler inheritance/BYPASSRLS", async () => {
  for (const [roleName, attribute, value] of [
    ["insideer_runtime", "rolbypassrls", true],
    ["insideer_scheduler", "rolinherit", true],
    ["insideer_scheduler", "rolbypassrls", false],
    ["insideer_provider_admin", "rolbypassrls", true],
    ["insideer_runtime", "rolsuper", "false"],
  ]) {
    const roles = expectedRoleRows();
    roles.find((role) => role.rolname === roleName)[attribute] = value;
    const { sql, calls } = recordingSql({ roles });
    await assert.rejects(bootstrapDatabaseRoles(sql, "create", passwords));
    assert.equal(calls.filter((call) => call.commit).length, 0);
  }
});
test("failure gate cannot be spoofed into secret-bearing diagnostics", () => {
  const error = Object.assign(new Error("synthetic-secret"), { gate: "synthetic-secret", code: "42501" });
  assert(!JSON.stringify(bootstrapFailure(error)).includes("synthetic-secret"));
});

test("behavior routing is allowed without widening scheduler content access", async () => {
  const { calls, sql } = recordingSql();
  await bootstrapDatabaseRoles(sql, "grant", {}, async () => "select 1;");
  const roster = calls.find((c) => c.text?.includes("as scheduler_unexpected"));
  const bounds = calls.find((c) => c.text?.includes("as scheduler_overprivileged"));
  assert.ok(roster.text.includes("'behavior_schedule_index'"));
  assert.ok(bounds.text.includes("'behavior_schedule_index'"));
  for (const table of [
    "behavior_analyses",
    "behavior_daily_inputs",
    "behavior_actor_bindings",
    "behavior_coverage_evidence",
  ])
    assert.equal(roster.text.includes("'" + table + "'"), false);
});
