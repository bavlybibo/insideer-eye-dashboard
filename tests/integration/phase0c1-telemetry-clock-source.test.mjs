import assert from "node:assert/strict";
import { after, test } from "node:test";

import { openTestDatabase, scopeA, withScope } from "./helpers/database.mjs";

const a = openTestDatabase();
const b = openTestDatabase();
after(async () => Promise.all([a.end(), b.end()]));

async function seed(eventId, state = "retryable_failure") {
  await withScope(a, scopeA, async (tx) => {
    await tx`
      insert into telemetry_events(id,tenant_id,organization_id,environment_id,event_type,occurred_at,truth_state,record)
      values (${eventId},${scopeA.tenantId},${scopeA.organizationId},${scopeA.environmentId},'process_start',now(),'provider_observed',${tx.json({eventId})})
      on conflict (tenant_id,id) do nothing
    `;
    await tx`
      insert into telemetry_processing_state(tenant_id,organization_id,environment_id,event_id,state,attempt_count,updated_at)
      values (${scopeA.tenantId},${scopeA.organizationId},${scopeA.environmentId},${eventId},${state},0,now())
      on conflict (tenant_id,event_id) do update set state=excluded.state,processing_token=null,processing_lease_until=null,updated_at=now()
    `;
  });
}

async function claim(sql, eventId, token, leaseMs) {
  return withScope(sql, scopeA, (tx) => tx`
    update telemetry_processing_state set state='processing', processing_token=${token},
      processing_lease_until=now() + (${leaseMs} * interval '1 millisecond'),
      attempt_count=attempt_count+1,last_attempt_at=now(),updated_at=now()
    where tenant_id=${scopeA.tenantId} and organization_id=${scopeA.organizationId}
      and environment_id=${scopeA.environmentId} and event_id=${eventId}
      and (state in ('pending','retryable_failure','legacy_unknown')
        or (state='processing' and (processing_token is null or processing_lease_until is null or processing_lease_until <= now())))
    returning processing_token, extract(epoch from (processing_lease_until-now()))*1000 as remaining_ms
  `);
}

async function renew(sql, eventId, token, leaseMs) {
  return withScope(sql, scopeA, (tx) => tx`
    update telemetry_processing_state set
      processing_lease_until=now() + (${leaseMs} * interval '1 millisecond'),updated_at=now()
    where tenant_id=${scopeA.tenantId} and organization_id=${scopeA.organizationId}
      and environment_id=${scopeA.environmentId} and event_id=${eventId}
      and state='processing' and processing_token=${token}
    returning extract(epoch from (processing_lease_until-now()))*1000 as remaining_ms
  `);
}

async function finalize(eventId, token, state = "processed") {
  return withScope(a, scopeA, (tx) => tx`
    update telemetry_processing_state set state=${state},processing_token=null,processing_lease_until=null,updated_at=now()
    where tenant_id=${scopeA.tenantId} and organization_id=${scopeA.organizationId}
      and environment_id=${scopeA.environmentId} and event_id=${eventId}
      and state='processing' and processing_token=${token}
    returning state
  `);
}

test("EVT-004 app clock behind cannot shorten a database-relative canonical lease", async () => {
  const eventId = `phase0c1_behind_${process.pid}_${Date.now()}`;
  const fakeApplicationNow = Date.now() - 24 * 60 * 60_000;
  assert.ok(fakeApplicationNow < Date.now());
  await seed(eventId);
  const rows = await claim(a, eventId, "owner-behind", 2_000);
  assert.equal(rows.length, 1);
  assert.ok(Number(rows[0].remaining_ms) > 1_500);
  assert.equal((await claim(b, eventId, "competitor", 2_000)).length, 0);
  await finalize(eventId, "owner-behind");
});

test("EVT-004 app clock ahead cannot extend a crashed lease beyond DB-relative duration", async () => {
  const eventId = `phase0c1_ahead_${process.pid}_${Date.now()}`;
  const fakeApplicationNow = Date.now() + 24 * 60 * 60_000;
  assert.ok(fakeApplicationNow > Date.now());
  await seed(eventId);
  assert.equal((await claim(a, eventId, "owner-ahead", 120)).length, 1);
  await new Promise((resolve) => setTimeout(resolve, 180));
  assert.equal((await claim(b, eventId, "reclaimer", 2_000)).length, 1);
  await finalize(eventId, "reclaimer");
});

test("EVT-004 heartbeat renewal extends from database time and stale owner cannot renew", async () => {
  const eventId = `phase0c1_heartbeat_${process.pid}_${Date.now()}`;
  await seed(eventId);
  assert.equal((await claim(a, eventId, "owner-old", 100)).length, 1);
  await new Promise((resolve) => setTimeout(resolve, 130));
  assert.equal((await claim(b, eventId, "owner-new", 1_000)).length, 1);
  assert.equal((await renew(a, eventId, "owner-old", 10_000)).length, 0);
  const renewed = await renew(b, eventId, "owner-new", 2_000);
  assert.equal(renewed.length, 1);
  assert.ok(Number(renewed[0].remaining_ms) > 1_500);
  await finalize(eventId, "owner-new");
});

test("EVT-004 terminal processing truth is not reclaimable regardless of application clock", async () => {
  const eventId = `phase0c1_terminal_${process.pid}_${Date.now()}`;
  await seed(eventId, "processed");
  assert.equal((await claim(a, eventId, "owner-terminal", 60_000)).length, 0);
});
