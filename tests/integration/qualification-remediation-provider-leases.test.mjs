import assert from "node:assert/strict";
import { after, test } from "node:test";

import { openSchedulerTestDatabase, openTestDatabase, scopeA, scopeB, withScope } from "./helpers/database.mjs";

const runtime = openTestDatabase();
const workerA = openSchedulerTestDatabase();
const workerB = openSchedulerTestDatabase();
const workerC = openSchedulerTestDatabase();
const created = new Set();

async function seed(scope, suffix, { availableDelayMs = 0, workKind = "patch" } = {}) {
  const id = `qualification_provider_${process.pid}_${Date.now()}_${suffix}`;
  const resourceId = `qualification_resource_${process.pid}_${Date.now()}_${suffix}`;
  created.add(`${scope.tenantId}:${id}`);
  await withScope(runtime, scope, async (tx) => {
    await tx`
      insert into remediation_provider_queue_index(
        id,work_kind,resource_id,tenant_id,organization_id,environment_id,state,
        available_at,lease_expires_at,lease_token,lease_owner_id,created_at,updated_at
      ) values(
        ${id},${workKind},${resourceId},${scope.tenantId},${scope.organizationId},${scope.environmentId},'queued',
        now() + (${availableDelayMs} * interval '1 millisecond'),null,null,null,now(),now()
      )
    `;
  });
  return id;
}

async function claim(sql, id, providerId, scope, leaseMs = 250) {
  return sql`
    with due as (
      select id from remediation_provider_queue_index
      where id=${id}
        and tenant_id=${scope.tenantId}
        and organization_id=${scope.organizationId}
        and environment_id=${scope.environmentId}
        and available_at <= now()
        and (state='queued' or (state='claimed' and lease_expires_at <= now()))
      for update skip locked
    )
    update remediation_provider_queue_index q
    set state='claimed',lease_owner_id=${providerId},lease_token=gen_random_uuid()::text,
        lease_expires_at=now() + (${leaseMs} * interval '1 millisecond'),updated_at=now()
    from due where q.id=due.id
    returning q.id,q.lease_owner_id,q.lease_token,
      extract(epoch from (q.lease_expires_at-now()))*1000 as remaining_ms
  `;
}

async function renew(sql, id, owner, token, leaseMs = 250) {
  return sql`
    update remediation_provider_queue_index
    set lease_expires_at=now() + (${leaseMs} * interval '1 millisecond'),updated_at=now()
    where id=${id} and state='claimed' and lease_owner_id=${owner} and lease_token=${token}
      and lease_expires_at > now()
    returning id,lease_token,extract(epoch from (lease_expires_at-now()))*1000 as remaining_ms
  `;
}

async function complete(sql, id, owner, token) {
  return sql`
    update remediation_provider_queue_index
    set state='done',lease_owner_id=null,lease_token=null,lease_expires_at=null,updated_at=now()
    where id=${id} and state='claimed' and lease_owner_id=${owner} and lease_token=${token}
      and lease_expires_at > now()
    returning id
  `;
}

async function cleanup() {
  for (const key of created) {
    const [tenantId, id] = key.split(":");
    const scope = tenantId === scopeB.tenantId ? scopeB : scopeA;
    try { await withScope(runtime, scope, (tx) => tx`delete from remediation_provider_queue_index where id=${id}`); } catch {}
  }
  await Promise.allSettled([runtime.end(), workerA.end(), workerB.end(), workerC.end()]);
}
after(cleanup);

test("multiple remediation-provider claimers have exactly one exclusive winner", async () => {
  const id = await seed(scopeA, "multi-race");
  const claims = await Promise.all([
    claim(workerA, id, "provider-a", scopeA, 2_000),
    claim(workerB, id, "provider-b", scopeA, 2_000),
    claim(workerC, id, "provider-c", scopeA, 2_000),
  ]);
  assert.equal(claims.reduce((sum, rows) => sum + rows.length, 0), 1);
  const winnerIndex = claims.findIndex((rows) => rows.length === 1);
  const winner = claims[winnerIndex][0];
  assert.ok(Number(winner.remaining_ms) > 1_500);
  const winnerSql = [workerA, workerB, workerC][winnerIndex];
  assert.equal((await complete(winnerSql, id, winner.lease_owner_id, winner.lease_token)).length, 1);
});

test("lease renewal is owner-and-token bound and stale owners cannot renew", async () => {
  const id = await seed(scopeA, "renew");
  const first = await claim(workerA, id, "provider-renew", scopeA, 180);
  assert.equal(first.length, 1);
  assert.equal((await renew(workerB, id, "wrong-owner", first[0].lease_token, 1_000)).length, 0);
  assert.equal((await renew(workerB, id, "provider-renew", "wrong-token", 1_000)).length, 0);
  const renewed = await renew(workerA, id, "provider-renew", first[0].lease_token, 700);
  assert.equal(renewed.length, 1);
  assert.ok(Number(renewed[0].remaining_ms) > 550);
  assert.equal((await complete(workerA, id, "provider-renew", first[0].lease_token)).length, 1);
});

test("crashed owner becomes reclaimable and its stale completion is rejected", async () => {
  const id = await seed(scopeA, "crash-reclaim");
  const first = await claim(workerA, id, "provider-crashed", scopeA, 120);
  assert.equal(first.length, 1);
  assert.equal((await claim(workerB, id, "provider-early", scopeA, 500)).length, 0);
  await new Promise((resolve) => setTimeout(resolve, 180));
  const reclaimed = await claim(workerB, id, "provider-reclaimer", scopeA, 800);
  assert.equal(reclaimed.length, 1);
  assert.notEqual(reclaimed[0].lease_token, first[0].lease_token);
  assert.equal((await renew(workerA, id, "provider-crashed", first[0].lease_token, 800)).length, 0);
  assert.equal((await complete(workerA, id, "provider-crashed", first[0].lease_token)).length, 0);
  assert.equal((await complete(workerB, id, "provider-reclaimer", reclaimed[0].lease_token)).length, 1);
});

test("duplicate completion is idempotent", async () => {
  const id = await seed(scopeA, "duplicate-complete");
  const lease = await claim(workerA, id, "provider-a", scopeA, 1_000);
  assert.equal(lease.length, 1);
  assert.equal((await complete(workerA, id, "provider-a", lease[0].lease_token)).length, 1);
  assert.equal((await complete(workerA, id, "provider-a", lease[0].lease_token)).length, 0);
});

test("application wall-clock +15m and -15m cannot change DB-authoritative ownership", async () => {
  const originalDateNow = Date.now;
  const id = await seed(scopeA, "clock-skew");
  try {
    Date.now = () => originalDateNow() + 15 * 60_000;
    const first = await claim(workerA, id, "provider-clock", scopeA, 180);
    assert.equal(first.length, 1);
    assert.ok(Number(first[0].remaining_ms) > 100 && Number(first[0].remaining_ms) < 400);

    Date.now = () => originalDateNow() - 15 * 60_000;
    assert.equal((await claim(workerB, id, "provider-competitor", scopeA, 500)).length, 0);
    await new Promise((resolve) => setTimeout(resolve, 240));
    const reclaimed = await claim(workerB, id, "provider-reclaimer", scopeA, 1_000);
    assert.equal(reclaimed.length, 1);
    assert.equal((await complete(workerA, id, "provider-clock", first[0].lease_token)).length, 0);
    assert.equal((await complete(workerB, id, "provider-reclaimer", reclaimed[0].lease_token)).length, 1);
  } finally {
    Date.now = originalDateNow;
  }
});

test("scheduler connection loss does not strand work after DB lease expiry", async () => {
  const id = await seed(scopeA, "disconnect-reconnect");
  const transient = openSchedulerTestDatabase();
  const claimed = await claim(transient, id, "provider-transient", scopeA, 120);
  assert.equal(claimed.length, 1);
  await transient.end();
  await new Promise((resolve) => setTimeout(resolve, 180));
  const reconnected = openSchedulerTestDatabase();
  try {
    const reclaimed = await claim(reconnected, id, "provider-reconnected", scopeA, 800);
    assert.equal(reclaimed.length, 1);
    assert.equal((await complete(reconnected, id, "provider-reconnected", reclaimed[0].lease_token)).length, 1);
  } finally {
    await reconnected.end();
  }
});

test("tenant/provider scope cannot claim another tenant queue item", async () => {
  const id = await seed(scopeB, "tenant-b");
  assert.equal((await claim(workerA, id, "provider-a", scopeA, 1_000)).length, 0);
  const own = await claim(workerB, id, "provider-b", scopeB, 1_000);
  assert.equal(own.length, 1);
  assert.equal((await complete(workerB, id, "provider-b", own[0].lease_token)).length, 1);
});

test("future poison work cannot block unrelated due work", async () => {
  const poisonId = await seed(scopeA, "poison", { availableDelayMs: 60_000 });
  const dueId = await seed(scopeA, "due");
  assert.equal((await claim(workerA, poisonId, "provider-a", scopeA, 1_000)).length, 0);
  const due = await claim(workerB, dueId, "provider-b", scopeA, 1_000);
  assert.equal(due.length, 1);
  assert.equal((await complete(workerB, dueId, "provider-b", due[0].lease_token)).length, 1);
});
