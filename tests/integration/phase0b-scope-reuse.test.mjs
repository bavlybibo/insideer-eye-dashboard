import assert from "node:assert/strict";
import { after, test } from "node:test";

import { openTestDatabase, scopeA, withScope } from "./helpers/database.mjs";

const sql = openTestDatabase();
after(async () => { await sql.end(); });

test("Phase 0B transaction-local RLS scope cannot leak into a later pooled request", async () => {
  await withScope(sql, scopeA, async (tx) => {
    const [row] = await tx`
      select current_setting('app.tenant_id', true) as tenant_id,
        current_setting('app.organization_id', true) as organization_id,
        current_setting('app.environment_id', true) as environment_id
    `;
    assert.equal(row.tenant_id, scopeA.tenantId);
    assert.equal(row.organization_id, scopeA.organizationId);
    assert.equal(row.environment_id, scopeA.environmentId);
  });
  const [row] = await sql`
    select current_setting('app.tenant_id', true) as tenant_id,
      current_setting('app.organization_id', true) as organization_id,
      current_setting('app.environment_id', true) as environment_id
  `;
  assert.ok(!row.tenant_id, `tenant scope leaked after transaction: ${row.tenant_id}`);
  assert.ok(!row.organization_id, `organization scope leaked after transaction: ${row.organization_id}`);
  assert.ok(!row.environment_id, `environment scope leaked after transaction: ${row.environment_id}`);
});

test("Phase 0B rollback clears transaction-local scope", async () => {
  await assert.rejects(
    withScope(sql, scopeA, async (tx) => {
      const [row] = await tx`select current_setting('app.tenant_id', true) as tenant_id`;
      assert.equal(row.tenant_id, scopeA.tenantId);
      throw new Error("intentional-rollback");
    }),
    /intentional-rollback/,
  );
  const [row] = await sql`select current_setting('app.tenant_id', true) as tenant_id`;
  assert.ok(!row.tenant_id, `tenant scope leaked after rollback: ${row.tenant_id}`);
});
