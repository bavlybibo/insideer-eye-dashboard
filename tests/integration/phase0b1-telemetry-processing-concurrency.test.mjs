import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { openTestDatabase, scopeA, withScope } from "./helpers/database.mjs";

const a = openTestDatabase();
const b = openTestDatabase();
after(async () => Promise.all([a.end(), b.end()]));
const suffix = `${process.pid}_${Date.now()}`;
const eventId = `phase0b1_evt_${suffix}`;

async function claim(sql, token, leaseMs) {
  return withScope(sql, scopeA, (tx) => tx`
    update telemetry_processing_state set
      state='processing', processing_token=${token},
      processing_lease_until=now() + (${leaseMs} * interval '1 millisecond'),
      attempt_count=attempt_count+1, last_attempt_at=now(), updated_at=now()
    where tenant_id=${scopeA.tenantId} and organization_id=${scopeA.organizationId}
      and environment_id=${scopeA.environmentId} and event_id=${eventId}
      and (state in ('pending','retryable_failure','legacy_unknown')
        or (state='processing' and (processing_token is null or processing_lease_until is null or processing_lease_until <= now())))
    returning processing_token
  `);
}

async function finalize(sql, token, state) {
  return withScope(sql, scopeA, (tx) => tx`
    update telemetry_processing_state set state=${state}, processing_token=null,
      processing_lease_until=null, updated_at=now()
    where tenant_id=${scopeA.tenantId} and event_id=${eventId}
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
    await tx`
      insert into telemetry_processing_recovery_index(tenant_id,organization_id,environment_id,event_id,state,attempt_count,available_at,updated_at)
      values (${scopeA.tenantId},${scopeA.organizationId},${scopeA.environmentId},${eventId},'retryable_failure',0,now(),now())
    `;
  });
});

test("Phase 0B.1 two processors cannot own the same live attempt", async () => {
  const [first, second] = await Promise.all([claim(a, "owner-a", 60_000), claim(b, "owner-b", 60_000)]);
  assert.equal(first.length + second.length, 1);
});

test("Phase 0B.1 stale owner cannot regress terminal processed truth", async () => {
  await withScope(a, scopeA, (tx) => tx`
    update telemetry_processing_state set state='processing',processing_token='owner-old',processing_lease_until=now()-interval '1 second'
    where tenant_id=${scopeA.tenantId} and event_id=${eventId}
  `);
  const reclaimed = await claim(b, "owner-new", 60_000);
  assert.equal(reclaimed.length, 1);
  assert.equal((await finalize(b, "owner-new", "processed")).length, 1);
  assert.equal((await finalize(a, "owner-old", "retryable_failure")).length, 0);
  const [row] = await withScope(a, scopeA, (tx) => tx`
    select state,processing_token from telemetry_processing_state where tenant_id=${scopeA.tenantId} and event_id=${eventId}
  `);
  assert.equal(row.state, "processed");
  assert.equal(row.processing_token, null);
});

test("Phase 0B.1 terminal duplicate cannot be reclaimed", async () => {
  const rows = await claim(a, "owner-after-terminal", 60_000);
  assert.equal(rows.length, 0);
});

test("Phase 0B.1 canonical ledger wins over stale routing metadata", async () => {
  await withScope(a, scopeA, async (tx) => {
    await tx`
      update telemetry_processing_recovery_index set state='retryable_failure', lease_id=null, lease_until=null, available_at=now()
      where tenant_id=${scopeA.tenantId} and event_id=${eventId}
    `;
    const [truth] = await tx`
      select state from telemetry_processing_state where tenant_id=${scopeA.tenantId} and event_id=${eventId}
    `;
    assert.equal(truth.state, "processed");
    await tx`delete from telemetry_processing_recovery_index where tenant_id=${scopeA.tenantId} and event_id=${eventId}`;
  });
});
