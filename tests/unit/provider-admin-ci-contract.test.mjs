import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const workflow = readFileSync(new URL("../../.github/workflows/quality.yml", import.meta.url), "utf8");
const authority = readFileSync(new URL("../../database/provider-admin-role-grants.sql", import.meta.url), "utf8");
const normalize = (text) => text.trim().replace(/\s+/gu, " ").toLowerCase();
const approved = authority
  .replace(/--[^\n]*/gu, "")
  .split(";")
  .map(normalize)
  .filter(Boolean)
  .map((sql) => sql.replace(/\bdatabase insideer_eye\b/u, "database insideer_eye_test") + ";");
const statements = (text) =>
  text
    .split(/\r?\n/u)
    .map(normalize)
    .filter((line) => /^(?:grant|revoke) .*\b(?:to|from) insideer_provider_admin\b/u.test(line));
const verify = (text) => assert.deepEqual(statements(text), approved);

test("CI provider-admin executes the exact six deployment grant statements", () => {
  assert.equal(approved.length, 6);
  verify(workflow);
  assert(
    approved.includes(
      "grant select, insert, update on table remediation_provider_identities to insideer_provider_admin;",
    ),
  );
  assert(
    approved.includes("grant select, insert on table remediation_provider_identity_events to insideer_provider_admin;"),
  );
  assert(
    approved.includes(
      "revoke update, delete on table remediation_provider_identity_events from insideer_provider_admin;",
    ),
  );
});

for (const [name, from, to] of [
  [
    "identity DELETE",
    "GRANT SELECT, INSERT, UPDATE ON TABLE remediation_provider_identities",
    "GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE remediation_provider_identities",
  ],
  [
    "event UPDATE",
    "GRANT SELECT, INSERT ON TABLE remediation_provider_identity_events",
    "GRANT SELECT, INSERT, UPDATE ON TABLE remediation_provider_identity_events",
  ],
  [
    "event DELETE",
    "GRANT SELECT, INSERT ON TABLE remediation_provider_identity_events",
    "GRANT SELECT, INSERT, DELETE ON TABLE remediation_provider_identity_events",
  ],
  [
    "grant option",
    "ON TABLE remediation_provider_identity_events TO insideer_provider_admin;",
    "ON TABLE remediation_provider_identity_events TO insideer_provider_admin WITH GRANT OPTION;",
  ],
  [
    "missing role reset",
    "REVOKE ALL ON ALL TABLES IN SCHEMA public FROM insideer_provider_admin;",
    "-- omitted role reset",
  ],
  [
    "missing event revoke",
    "REVOKE UPDATE, DELETE ON TABLE remediation_provider_identity_events FROM insideer_provider_admin;",
    "-- omitted event revoke",
  ],
  [
    "wrong schema",
    "ON TABLE remediation_provider_identities TO insideer_provider_admin;",
    "ON TABLE other.remediation_provider_identities TO insideer_provider_admin;",
  ],
]) {
  test(`CI contract rejects ${name} drift`, () => {
    assert(workflow.includes(from));
    assert.throws(() => verify(workflow.replace(from, to)));
  });
}

test("CI contract rejects duplicate grants and added membership", () => {
  assert.throws(() =>
    verify(workflow + "\nGRANT SELECT ON TABLE remediation_provider_identities TO insideer_provider_admin;\n"),
  );
  assert.throws(() => verify(workflow + "\nGRANT insideer TO insideer_provider_admin;\n"));
});

test("CI provider-admin creation remains restricted", () => {
  const create = workflow.split(/\r?\n/u).find((line) => /CREATE ROLE insideer_provider_admin /u.test(line));
  assert(create);
  for (const restriction of ["LOGIN", "NOSUPERUSER", "NOCREATEDB", "NOCREATEROLE", "NOINHERIT", "NOBYPASSRLS"]) {
    assert(new RegExp(`\\b${restriction}\\b`, "u").test(create), restriction);
  }
});
