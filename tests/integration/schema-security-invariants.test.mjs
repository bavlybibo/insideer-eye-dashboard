import assert from "node:assert/strict";
import { after, test } from "node:test";

import { openTestDatabase } from "./helpers/database.mjs";

const sql = openTestDatabase();
after(async () => { await sql.end(); });

test("security-sensitive tenant tables keep FORCE RLS enabled", async () => {
  const expected = ["registration_requests", "support_internal_notes", "support_ticket_history", "support_realtime_events", "remote_support_sessions"];
  const rows = await sql`
    select c.relname, c.relrowsecurity, c.relforcerowsecurity
    from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname in ${sql(expected)}
  `;
  assert.equal(rows.length, expected.length);
  for (const row of rows) {
    assert.equal(row.relrowsecurity, true, `${row.relname} must have RLS enabled`);
    assert.equal(row.relforcerowsecurity, true, `${row.relname} must FORCE RLS`);
  }
});

test("remote support database invariant allows one non-terminal session per scoped ticket", async () => {
  const rows = await sql`
    select indexdef from pg_indexes
    where schemaname='public' and indexname='remote_support_one_nonterminal_session_per_ticket_idx'
  `;
  assert.equal(rows.length, 1);
  const definition = String(rows[0].indexdef).toLowerCase();
  assert.match(definition, /unique index/);
  for (const state of ["requested", "waiting_for_consent", "active", "paused"]) assert.match(definition, new RegExp(state));
});

test("OIDC bootstrap policy is exact-state scoped rather than broad pre-auth access", async () => {
  const rows = await sql`
    select pg_get_expr(p.polqual, p.polrelid) as using_expression
    from pg_policy p join pg_class c on c.oid=p.polrelid
    where c.relname='oidc_auth_transactions' and p.polname='insideer_oidc_state_lookup_policy'
  `;
  assert.equal(rows.length, 1);
  const expression = String(rows[0].using_expression);
  assert.match(expression, /app\.oidc_state_hash/);
  assert.match(expression, /state_hash/);
});
