import assert from "node:assert/strict";
import { after, test } from "node:test";
import postgres from "postgres";
import { createHash, randomBytes } from "node:crypto";

const runtimeUrl = process.env.TEST_DATABASE_RUNTIME_URL;
const schedulerUrl = process.env.TEST_DATABASE_SCHEDULER_URL;
const adminUrl = process.env.TEST_DATABASE_PROVIDER_ADMIN_URL;
const ownerUrl = process.env.TEST_DATABASE_OWNER_URL;
if (!runtimeUrl || !schedulerUrl || !adminUrl || !ownerUrl)
  throw new Error("Provider lifecycle qualification requires runtime, scheduler, provider-admin, and owner test URLs.");
const scheduler = postgres(schedulerUrl, { max: 2 });
const admin = postgres(adminUrl, { max: 2 });
const owner = postgres(ownerUrl, { max: 1 });

const scope = {
  tenantId: "qualification-tenant-a",
  organizationId: "qualification-org-a",
  environmentId: "qualification-env-a",
};
async function scoped(work) {
  return admin.begin(async (tx) => {
    await tx`select set_config('app.tenant_id',${scope.tenantId},true),set_config('app.organization_id',${scope.organizationId},true),set_config('app.environment_id',${scope.environmentId},true)`;
    return work(tx);
  });
}
function credential(id) {
  const raw = `ieprov_${id}.${randomBytes(32).toString("base64url")}`;
  return { raw, sha: createHash("sha256").update(raw).digest("hex") };
}
const providerId = `qualification-provider-${process.pid}`;
after(async () => {
  await owner`delete from remediation_provider_identity_events where provider_id=${providerId}`;
  await owner`delete from remediation_provider_identities where provider_id=${providerId}`;
  await Promise.all([scheduler.end(), admin.end(), owner.end()]);
});

test("provider admin role is RLS scoped and runtime role cannot read credential digests", async () => {
  const id = `cred_${randomBytes(8).toString("hex")}`;
  const c = credential(id);
  await scoped(
    (tx) =>
      tx`insert into remediation_provider_identities(provider_id,credential_id,credential_sha256,tenant_id,organization_id,environment_id,capabilities,expires_at) values(${providerId},${id},${c.sha},${scope.tenantId},${scope.organizationId},${scope.environmentId},array['patch']::text[],now()+interval '1 hour')`,
  );
  const rows = await scheduler`select credential_id from remediation_provider_identities where credential_id=${id}`;
  assert.equal(rows.length, 1);
  const runtime = postgres(runtimeUrl, { max: 1 });
  await assert.rejects(() => runtime`select credential_sha256 from remediation_provider_identities limit 1`);
  await runtime.end();
});

test("rotation overlap accepts old credential only until DB-authoritative grace deadline", async () => {
  const oldId = `old_${randomBytes(8).toString("hex")}`;
  const newId = `new_${randomBytes(8).toString("hex")}`;
  const old = credential(oldId),
    next = credential(newId);
  await scoped(async (tx) => {
    await tx`insert into remediation_provider_identities(provider_id,credential_id,credential_sha256,tenant_id,organization_id,environment_id,capabilities,expires_at) values(${providerId},${oldId},${old.sha},${scope.tenantId},${scope.organizationId},${scope.environmentId},array['patch']::text[],now()+interval '1 hour')`;
    await tx`update remediation_provider_identities set rotated_at=now(),grace_until=now()+interval '150 milliseconds' where credential_id=${oldId}`;
    await tx`insert into remediation_provider_identities(provider_id,credential_id,credential_sha256,tenant_id,organization_id,environment_id,capabilities,expires_at,rotated_from_credential_id) values(${providerId},${newId},${next.sha},${scope.tenantId},${scope.organizationId},${scope.environmentId},array['patch']::text[],now()+interval '1 hour',${oldId})`;
  });
  const before =
    await scheduler`select credential_id from remediation_provider_identities where credential_id=${oldId} and revoked_at is null and expires_at>now() and (rotated_at is null or grace_until>now())`;
  assert.equal(before.length, 1);
  await new Promise((resolve) => setTimeout(resolve, 220));
  const afterGrace =
    await scheduler`select credential_id from remediation_provider_identities where credential_id=${oldId} and revoked_at is null and expires_at>now() and (rotated_at is null or grace_until>now())`;
  assert.equal(afterGrace.length, 0);
  const replacement =
    await scheduler`select credential_id from remediation_provider_identities where credential_id=${newId} and revoked_at is null and expires_at>now()`;
  assert.equal(replacement.length, 1);
});

test("revocation and expiry fail closed", async () => {
  const revokedId = `rev_${randomBytes(8).toString("hex")}`;
  const expiredId = `exp_${randomBytes(8).toString("hex")}`;
  const a = credential(revokedId),
    b = credential(expiredId);
  await scoped(async (tx) => {
    await tx`insert into remediation_provider_identities(provider_id,credential_id,credential_sha256,tenant_id,organization_id,environment_id,capabilities,expires_at,revoked_at) values(${providerId},${revokedId},${a.sha},${scope.tenantId},${scope.organizationId},${scope.environmentId},array['patch']::text[],now()+interval '1 hour',now())`;
    await tx`insert into remediation_provider_identities(provider_id,credential_id,credential_sha256,tenant_id,organization_id,environment_id,capabilities,expires_at) values(${providerId},${expiredId},${b.sha},${scope.tenantId},${scope.organizationId},${scope.environmentId},array['patch']::text[],now()-interval '1 second')`;
  });
  assert.equal(
    (
      await scheduler`select 1 from remediation_provider_identities where credential_id=${revokedId} and revoked_at is null and expires_at>now()`
    ).length,
    0,
  );
  assert.equal(
    (
      await scheduler`select 1 from remediation_provider_identities where credential_id=${expiredId} and revoked_at is null and expires_at>now()`
    ).length,
    0,
  );
});
