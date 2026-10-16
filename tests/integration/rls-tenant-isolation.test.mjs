import assert from "node:assert/strict";
import { after, test } from "node:test";

import { openTestDatabase, scopeA, scopeB, withScope } from "./helpers/database.mjs";

const sql = openTestDatabase();
after(async () => { await sql.end(); });
const suffix = `${process.pid}_${Date.now()}`;
const email = `r9-${suffix}@example.test`;
const ids = [`r9_a_${suffix}`, `r9_b_${suffix}`];

test("integration runner uses a NOBYPASSRLS, non-superuser runtime role", async () => {
  const [role] = await sql`select r.rolsuper, r.rolbypassrls from pg_roles r where r.rolname=current_user`;
  assert.equal(role.rolsuper, false, "runtime integration role must not be superuser");
  assert.equal(role.rolbypassrls, false, "runtime integration role must not BYPASSRLS");
});

test("registration requests are isolated by tenant/org/environment RLS", async () => {
  try {
    await withScope(sql, scopeA, async (tx) => {
      await tx`insert into registration_requests(id,email,full_name,organization,status,tenant_id,organization_id,environment_id) values (${ids[0]},${email},'R9 Tenant A','R9','pending',${scopeA.tenantId},${scopeA.organizationId},${scopeA.environmentId})`;
    });
    await withScope(sql, scopeB, async (tx) => {
      await tx`insert into registration_requests(id,email,full_name,organization,status,tenant_id,organization_id,environment_id) values (${ids[1]},${email},'R9 Tenant B','R9','pending',${scopeB.tenantId},${scopeB.organizationId},${scopeB.environmentId})`;
    });

    const rowsA = await withScope(sql, scopeA, (tx) => tx`select id from registration_requests where email=${email} order by id`);
    const rowsB = await withScope(sql, scopeB, (tx) => tx`select id from registration_requests where email=${email} order by id`);
    assert.deepEqual(rowsA.map((row) => row.id), [ids[0]]);
    assert.deepEqual(rowsB.map((row) => row.id), [ids[1]]);

    const unscoped = await sql`select id from registration_requests where email=${email}`;
    assert.equal(unscoped.length, 0, "FORCE RLS must fail closed without scope settings");
  } finally {
    await withScope(sql, scopeA, (tx) => tx`delete from registration_requests where id=${ids[0]}`);
    await withScope(sql, scopeB, (tx) => tx`delete from registration_requests where id=${ids[1]}`);
  }
});
