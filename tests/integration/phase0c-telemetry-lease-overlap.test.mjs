import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { openTestDatabase, scopeA, withScope } from "./helpers/database.mjs";

const a = openTestDatabase();
const b = openTestDatabase();
after(async () => Promise.all([a.end(), b.end()]));
const eventId = `phase0c_lease_${process.pid}_${Date.now()}`;

async function claim(sql, token, leaseMs) {
  return withScope(sql, scopeA, (tx) => tx`
    update telemetry_processing_state set state='processing', processing_token=${token},
      processing_lease_until=now() + (${leaseMs} * interval '1 millisecond'), attempt_count=attempt_count+1, last_attempt_at=now(), updated_at=now()
    where tenant_id=${scopeA.tenantId} and organization_id=${scopeA.organizationId}
      and environment_id=${scopeA.environmentId} and event_id=${eventId}
      and (state in ('pending','retryable_failure','legacy_unknown')
        or (state='processing' and (processing_token is null or processing_lease_until is null or processing_lease_until <= now())))
    returning processing_token, processing_lease_until
  `);
}

async function renew(sql, token, leaseMs) {
  return withScope(sql, scopeA, (tx) => tx`
    update telemetry_processing_state set processing_lease_until=now() + (${leaseMs} * interval '1 millisecond'), updated_at=now()
    where tenant_id=${scopeA.tenantId} and organization_id=${scopeA.organizationId}
      and environment_id=${scopeA.environmentId} and event_id=${eventId}
      and state='processing' and processing_token=${token}
    returning processing_token, processing_lease_until
  `);
}

async function finalize(sql, token, state) {
  return withScope(sql, scopeA, (tx) => tx`
    update telemetry_processing_state set state=${state}, processing_token=null, processing_lease_until=null, updated_at=now()
    where tenant_id=${scopeA.tenantId} and organization_id=${scopeA.organizationId}
      and environment_id=${scopeA.environmentId} and event_id=${eventId}
      and state='processing' and processing_token=${token}
    returning state
  `);
}

before(async () => {
  await withScope(a, scopeA, async (tx) => {
    await tx`
      insert into telemetry_events(id,tenant_id,organization_id,environment_id,event_type,occurred_at,truth_state,record)
      values (${eventId},${scopeA.tenantId},${scopeA.organizationId},${scopeA.environmentId},'process_start',now(),'provider_observed',${tx.json({eventId})})
    `;
    await tx`
      insert into telemetry_processing_state(tenant_id,organization_id,environment_id,event_id,state,attempt_count,updated_at)
      values (${scopeA.tenantId},${scopeA.organizationId},${scopeA.environmentId},${eventId},'retryable_failure',0,now())
    `;
  });
});

test("Phase 0C a live owner can renew past the original lease and block reclaim", async () => {
  assert.equal((await claim(a, "owner-a", 100)).length, 1);
  assert.equal((await renew(a, "owner-a", 60_000)).length, 1);
  await new Promise((resolve) => setTimeout(resolve, 150));
  assert.equal((await claim(b, "owner-b", 60_000)).length, 0);
  assert.equal((await finalize(a, "owner-a", "processed")).length, 1);
});

test("Phase 0C stale owner cannot renew or finalize after a legitimate reclaim", async () => {
  await withScope(a, scopeA, (tx) => tx`
    update telemetry_processing_state set state='processing', processing_token='owner-old',
      processing_lease_until=now()-interval '1 second' where tenant_id=${scopeA.tenantId} and event_id=${eventId}
  `);
  assert.equal((await claim(b, "owner-new", 60_000)).length, 1);
  assert.equal((await renew(a, "owner-old", 120_000)).length, 0);
  assert.equal((await finalize(b, "owner-new", "processed")).length, 1);
  assert.equal((await finalize(a, "owner-old", "retryable_failure")).length, 0);
});
