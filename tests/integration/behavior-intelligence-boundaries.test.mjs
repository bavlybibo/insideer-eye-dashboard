import assert from "node:assert/strict";
import { after, test } from "node:test";
import { randomUUID } from "node:crypto";
import { openTestDatabase, openSchedulerTestDatabase, scopeA, withScope } from "./helpers/database.mjs";
const a = openTestDatabase(),
  b = openTestDatabase();
after(async () => Promise.all([a.end(), b.end()]));
const digest = "a".repeat(64);
function record(scope = scopeA) {
  return { ...scope, userId: "behavior-test-user", date: "2026-12-01", model: { modelSha256: digest } };
}
async function seed() {
  const id = "behavior-test-" + randomUUID();
  await withScope(
    a,
    scopeA,
    (tx) => tx`insert into behavior_analyses
(tenant_id,organization_id,environment_id,id,user_id,analysis_date,model_sha256,input_sha256,state,record)
values(${scopeA.tenantId},${scopeA.organizationId},${scopeA.environmentId},${id},'behavior-test-user','2026-12-01',${digest},${id},'pending',${tx.json(record())})`,
  );
  return id;
}
test("behavior tables enforce RLS and exact JSON scope", async () => {
  const tables = [
    "behavior_actor_bindings",
    "behavior_coverage_evidence",
    "behavior_daily_inputs",
    "behavior_analyses",
    "behavior_review_events",
    "behavior_schedule_index",
  ];
  const rows = await a`select relname,relrowsecurity,relforcerowsecurity from pg_class where relname in ${a(tables)}`;
  assert.equal(rows.length, 6);
  for (const r of rows) {
    assert.equal(r.relrowsecurity, true);
    assert.equal(r.relforcerowsecurity, true);
  }
  await assert.rejects(
    withScope(
      a,
      scopeA,
      (
        tx,
      ) => tx`insert into behavior_analyses(tenant_id,organization_id,environment_id,id,user_id,analysis_date,model_sha256,input_sha256,state,record)
 values(${scopeA.tenantId},${scopeA.organizationId},${scopeA.environmentId},${randomUUID()},'behavior-test-user','2026-12-01',${digest},${randomUUID()},'pending',${tx.json(record({ ...scopeA, environmentId: "other" }))})`,
    ),
    { code: "23514" },
  );
});
test("analysis identity is environment-scoped and claims have one live owner", async () => {
  const id = await seed();
  const claim = (sql) =>
    withScope(
      sql,
      scopeA,
      (
        tx,
      ) => tx`update behavior_analyses set state='running',attempt_token=${randomUUID()},lease_until=clock_timestamp()+interval '60 seconds'
 where tenant_id=${scopeA.tenantId} and organization_id=${scopeA.organizationId} and environment_id=${scopeA.environmentId} and id=${id} and state='pending' returning attempt_token`,
    );
  const claims = await Promise.all([claim(a), claim(b)]);
  assert.equal(claims[0].length + claims[1].length, 1);
  const foreign = await withScope(
    a,
    { ...scopeA, environmentId: "other" },
    (tx) => tx`select id from behavior_analyses where id=${id}`,
  );
  assert.equal(foreign.length, 0);
  const stale = await withScope(
    a,
    scopeA,
    (tx) => tx`update behavior_analyses set state='completed' where id=${id} and attempt_token='stale' returning id`,
  );
  assert.equal(stale.length, 0);
});
test("terminal outcomes and analyst reviews are immutable", async () => {
  const id = await seed();
  await withScope(a, scopeA, (tx) => tx`update behavior_analyses set state='completed' where id=${id}`);
  await assert.rejects(
    withScope(
      a,
      scopeA,
      (tx) => tx`update behavior_analyses set record=record||'{"changed":true}'::jsonb where id=${id}`,
    ),
    /immutable/,
  );
  const review = randomUUID();
  await withScope(
    a,
    scopeA,
    (
      tx,
    ) => tx`insert into behavior_review_events(tenant_id,organization_id,environment_id,id,analysis_id,reviewer_id,disposition,note)
 values(${scopeA.tenantId},${scopeA.organizationId},${scopeA.environmentId},${review},${id},'test-reviewer','needs_context','Dedicated synthetic integration fixture')`,
  );
  await assert.rejects(
    withScope(a, scopeA, (tx) => tx`update behavior_review_events set note='changed' where id=${review}`),
  );
  await assert.rejects(withScope(a, scopeA, (tx) => tx`delete from behavior_analyses where id=${id}`));
});
test("scheduler can read routing metadata but cannot read behavior content", async () => {
  const scheduler = openSchedulerTestDatabase();
  try {
    await scheduler`select job_id from behavior_schedule_index limit 1`;
    for (const name of [
      "behavior_analyses",
      "behavior_daily_inputs",
      "behavior_coverage_evidence",
      "behavior_actor_bindings",
      "behavior_review_events",
    ])
      await assert.rejects(scheduler`select * from ${scheduler(name)} limit 1`, { code: "42501" });
  } finally {
    await scheduler.end();
  }
});
