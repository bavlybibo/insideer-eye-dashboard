import assert from "node:assert/strict";
import { after, test } from "node:test";

import { openTestDatabase, scopeA, scopeB, withScope } from "./helpers/database.mjs";

const sql = openTestDatabase();
after(async () => { await sql.end(); });
const suffix = `${process.pid}_${Date.now()}`;
const eventA = `phase0_event_a_${suffix}`;
const eventB = `phase0_event_b_${suffix}`;
const runA = `phase0_hunt_a_${suffix}`;
const runB = `phase0_hunt_b_${suffix}`;

async function insertEvent(scope, id) {
  const now = new Date().toISOString();
  await withScope(sql, scope, (tx) => tx`
    insert into telemetry_events(id,tenant_id,organization_id,environment_id,event_type,occurred_at,truth_state,record)
    values(${id},${scope.tenantId},${scope.organizationId},${scope.environmentId},'process_started',${now},'provider_observed',${tx.json({eventId:id,...scope,eventType:'process_started',occurredAt:now,truthState:'provider_observed'})})
  `);
}

async function insertRun(scope, id) {
  const now = new Date().toISOString();
  await withScope(sql, scope, (tx) => tx`
    insert into hunting_query_runs(tenant_id,organization_id,environment_id,id,actor_id,table_name,row_count,filter_count,time_range_hours,duration_ms,query,observed_at)
    values(${scope.tenantId},${scope.organizationId},${scope.environmentId},${id},'phase0-test','EndpointEvents',0,0,24,1,${tx.json({table:'EndpointEvents'})},${now})
  `);
}

test("Phase 0 hunting evidence and run history fail closed outside transaction-local RLS scope", async () => {
  try {
    await insertEvent(scopeA, eventA); await insertEvent(scopeB, eventB);
    await insertRun(scopeA, runA); await insertRun(scopeB, runB);
    const aEvents = await withScope(sql, scopeA, (tx) => tx`select id from telemetry_events where id in (${eventA},${eventB}) order by id`);
    const bEvents = await withScope(sql, scopeB, (tx) => tx`select id from telemetry_events where id in (${eventA},${eventB}) order by id`);
    assert.deepEqual(aEvents.map((row) => row.id), [eventA]);
    assert.deepEqual(bEvents.map((row) => row.id), [eventB]);
    const aRuns = await withScope(sql, scopeA, (tx) => tx`select id from hunting_query_runs where id in (${runA},${runB}) order by id`);
    const bRuns = await withScope(sql, scopeB, (tx) => tx`select id from hunting_query_runs where id in (${runA},${runB}) order by id`);
    assert.deepEqual(aRuns.map((row) => row.id), [runA]);
    assert.deepEqual(bRuns.map((row) => row.id), [runB]);
    assert.equal((await sql`select id from telemetry_events where id in (${eventA},${eventB})`).length, 0);
    assert.equal((await sql`select id from hunting_query_runs where id in (${runA},${runB})`).length, 0);
  } finally {
    await withScope(sql, scopeA, async (tx) => { await tx`delete from hunting_query_runs where id=${runA}`; await tx`delete from telemetry_events where id=${eventA}`; });
    await withScope(sql, scopeB, async (tx) => { await tx`delete from hunting_query_runs where id=${runB}`; await tx`delete from telemetry_events where id=${eventB}`; });
  }
});
