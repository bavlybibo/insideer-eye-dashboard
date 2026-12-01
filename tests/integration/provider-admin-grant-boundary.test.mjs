import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import postgres from "postgres";

const url = process.env.TEST_DATABASE_PROVIDER_ADMIN_URL;
if (!url || !decodeURIComponent(new URL(url).pathname).toLowerCase().includes("test")) {
  throw new Error("A disposable TEST_DATABASE_PROVIDER_ADMIN_URL containing test is required.");
}
const admin = postgres(url, { max: 1 });
after(() => admin.end({ timeout: 5 }));
const scope = {
  tenant: "provider-grants-test-a",
  organization: "provider-grants-test-org",
  environment: "provider-grants-test-env",
};
const scoped = (tx, tenant = scope.tenant) =>
  tx`select set_config('app.tenant_id',${tenant},true),set_config('app.organization_id',${scope.organization},true),set_config('app.environment_id',${scope.environment},true)`;
const denied = (error) => error?.code === "42501";

test("provider-admin exact effective grants and restrictive role attributes", async () => {
  const [role] =
    await admin`select current_user as name,rolcanlogin,rolsuper,rolcreatedb,rolcreaterole,rolinherit,rolreplication,rolbypassrls from pg_roles where rolname=current_user`;
  assert.equal(role.name, "insideer_provider_admin");
  assert.equal(role.rolcanlogin, true);
  for (const name of ["rolsuper", "rolcreatedb", "rolcreaterole", "rolinherit", "rolreplication", "rolbypassrls"])
    assert.equal(role[name], false, name);
  for (const [table, allowed] of [
    ["remediation_provider_identities", ["SELECT", "INSERT", "UPDATE"]],
    ["remediation_provider_identity_events", ["SELECT", "INSERT"]],
  ]) {
    for (const privilege of ["SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER"]) {
      const [value] =
        await admin`select has_table_privilege(current_user,${`public.${table}`},${privilege}) as allowed,has_table_privilege(current_user,${`public.${table}`},${privilege + " WITH GRANT OPTION"}) as delegable`;
      assert.equal(value.allowed, allowed.includes(privilege), `${table} ${privilege}`);
      assert.equal(value.delegable, false, `${table} ${privilege} delegation`);
    }
    const [rls] =
      await admin`select relrowsecurity,relforcerowsecurity from pg_class where oid=${`public.${table}`}::regclass`;
    assert.equal(rls.relrowsecurity, true);
    assert.equal(rls.relforcerowsecurity, true);
  }
});

test("provider-admin cannot delete identities or mutate append-only events", async () => {
  for (const statement of [
    "delete from remediation_provider_identities where false",
    "update remediation_provider_identity_events set result='failed' where false",
    "delete from remediation_provider_identity_events where false",
    "truncate remediation_provider_identity_events",
  ])
    await assert.rejects(
      () =>
        admin.begin(async (tx) => {
          await scoped(tx);
          await tx.unsafe(statement);
        }),
      denied,
    );
});

test("provider-admin can append and update only in its RLS scope; fixture rolls back", async () => {
  const rollback = new Error("ROLL_BACK_DISPOSABLE_PROVIDER_FIXTURE");
  const provider = `grant-test-${randomUUID()}`,
    credential = randomUUID();
  const digest = createHash("sha256").update(randomBytes(32)).digest("hex");
  await assert.rejects(
    () =>
      admin.begin(async (tx) => {
        await scoped(tx);
        await tx`insert into remediation_provider_identities(provider_id,credential_id,credential_sha256,tenant_id,organization_id,environment_id,capabilities,expires_at) values(${provider},${credential},${digest},${scope.tenant},${scope.organization},${scope.environment},array['patch']::text[],now()+interval '1 hour')`;
        const updated =
          await tx`update remediation_provider_identities set description='disposable grant acceptance' where credential_id=${credential} returning credential_id`;
        assert.equal(updated.length, 1);
        await tx`insert into remediation_provider_identity_events(event_id,provider_id,credential_id,tenant_id,organization_id,environment_id,actor_id,action,result) values(${randomUUID()},${provider},${credential},${scope.tenant},${scope.organization},${scope.environment},'synthetic-test','issued','success')`;
        assert.equal(
          (await tx`select event_id from remediation_provider_identity_events where credential_id=${credential}`)
            .length,
          1,
        );
        await scoped(tx, "provider-grants-test-other");
        assert.equal(
          (await tx`select credential_id from remediation_provider_identities where credential_id=${credential}`)
            .length,
          0,
        );
        assert.equal(
          (await tx`select event_id from remediation_provider_identity_events where credential_id=${credential}`)
            .length,
          0,
        );
        await assert.rejects(
          () =>
            tx.savepoint(
              (savepoint) =>
                savepoint`insert into remediation_provider_identity_events(event_id,provider_id,tenant_id,organization_id,environment_id,actor_id,action,result) values(${randomUUID()},${provider},${scope.tenant},${scope.organization},${scope.environment},'synthetic-test','issued','success')`,
            ),
          denied,
        );
        throw rollback;
      }),
    (error) => error === rollback,
  );
  await scopedReadback();
  async function scopedReadback() {
    await admin.begin(async (tx) => {
      await scoped(tx);
      assert.equal(
        (await tx`select credential_id from remediation_provider_identities where credential_id=${credential}`).length,
        0,
      );
      assert.equal(
        (await tx`select event_id from remediation_provider_identity_events where credential_id=${credential}`).length,
        0,
      );
    });
  }
});
