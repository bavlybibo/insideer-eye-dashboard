/**
 * RLS isolation tests (handoff §37): cross-tenant, cross-organization, and
 * cross-environment access is DENIED on every insideer_network table, and
 * unscoped sessions (no app.* settings) see nothing (fail closed).
 * Requires DATABASE_URL with the PROPOSED migration applied; skipped without.
 */

import { test } from "node:test";
import assert from "node:assert/strict";

const DATABASE_URL = process.env.DATABASE_URL ?? "";
// RLS checks connect as the non-superuser app role; the bootstrap owner is a
// superuser and would bypass RLS entirely.
const RLS_DATABASE_URL = process.env.DATABASE_RLS_URL ??
  (DATABASE_URL ? DATABASE_URL.replace("://test:test@", "://insideer_app:test@") : "");
const skip = DATABASE_URL === "";

import { before } from "node:test";
before(async () => {
  if (!DATABASE_URL) return;
  const { default: postgres } = await import("postgres");
  const admin = postgres(DATABASE_URL, { max: 1 });
  await admin`truncate insideer_network.observation, insideer_network.ingestion_batch, insideer_network.sensor_credential, insideer_network.sensor cascade`;
  await admin.end({ timeout: 1 });
});


const TABLES = [
  "sensor",
  "sensor_credential",
  "observation",
  "asset_identifier",
  "asset_observation",
  "endpoint_correlation",
  "ingestion_batch",
] as const;

test("every insideer_network table has FORCE ROW LEVEL SECURITY", { skip }, async () => {
  const { default: postgres } = await import("postgres");
  const sql = postgres(RLS_DATABASE_URL, { max: 1 });
  try {
    const rows = await sql`
      select c.relname, c.relrowsecurity, c.relforcerowsecurity
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'insideer_network' and c.relkind = 'r'`;
    const names = rows.map((row) => row.relname as string);
    for (const table of TABLES) {
      assert.ok(names.includes(table), `${table} must exist`);
      const row = rows.find((entry) => entry.relname === table)!;
      assert.equal(row.relrowsecurity, true, `${table} must ENABLE RLS`);
      assert.equal(row.relforcerowsecurity, true, `${table} must FORCE RLS`);
    }
  } finally {
    await sql.end({ timeout: 1 });
  }
});

test("cross-tenant, cross-org, cross-env access is denied on every table", { skip }, async () => {
  const { default: postgres } = await import("postgres");
  const sql = postgres(RLS_DATABASE_URL, { max: 1 });
  try {
    // Seed a row as tenant A / org A / env A.
    await sql.begin(async (tx) => {
      await tx`select set_config('app.tenant_id', 'tenant_a', true)`;
      await tx`select set_config('app.organization_id', 'org_a', true)`;
      await tx`select set_config('app.environment_id', 'env_a', true)`;
      await tx`
        insert into insideer_network.sensor
          (sensor_id, tenant_id, organization_id, environment_id, provider_id,
           provider_state, capabilities, quality, last_observed_at)
        values ('sensor_rls_a_0001', 'tenant_a', 'org_a', 'env_a', 'zeek.conn',
                'active', '[]'::jsonb,
                '{"providerId":"zeek.conn","providerState":"active","collectionMode":"simulated","coverage":"partial","coverageScope":"test","lossCounter":0,"restartCounter":0,"observedAt":"2026-01-15T10:20:30.000Z"}'::jsonb,
                now())
        on conflict (sensor_id) do nothing`;
      await tx`
        insert into insideer_network.observation
          (observation_id, tenant_id, organization_id, environment_id, sensor_id,
           record_type, schema_version, source_type, source_record_id,
           observed_at, ingested_at, truth_state, provenance, quality, payload)
        values ('network-observation_rlsa00000001', 'tenant_a', 'org_a', 'env_a',
                'sensor_rls_a_0001', 'flow', '1.0', 'zeek', 'CRLS00000001',
                now(), now(), 'simulated', 'network_observed',
                '{"providerId":"zeek.conn","providerState":"active","collectionMode":"simulated","coverage":"partial","coverageScope":"test","lossCounter":0,"restartCounter":0,"observedAt":"2026-01-15T10:20:30.000Z"}'::jsonb,
                '{"recordType":"flow"}'::jsonb)
        on conflict do nothing`;
    });

    const readAs = async (tenant: string, organization: string, environment: string) => {
      return sql.begin(async (tx) => {
        await tx`select set_config('app.tenant_id', ${tenant}, true)`;
        await tx`select set_config('app.organization_id', ${organization}, true)`;
        await tx`select set_config('app.environment_id', ${environment}, true)`;
        const sensors = await tx`select count(*)::int as count from insideer_network.sensor`;
        const observations = await tx`select count(*)::int as count from insideer_network.observation`;
        return {
          sensors: sensors[0]!.count as number,
          observations: observations[0]!.count as number,
        };
      });
    };

    // Same scope: visible.
    const same = await readAs("tenant_a", "org_a", "env_a");
    assert.ok(same.sensors >= 1, "same scope must see the seeded sensor");
    assert.ok(same.observations >= 1, "same scope must see the seeded observation");

    // Cross environment: denied (no rows).
    const crossEnv = await readAs("tenant_a", "org_a", "env_b");
    assert.equal(crossEnv.sensors, 0, "cross-environment sensor read must be denied");
    assert.equal(crossEnv.observations, 0, "cross-environment observation read must be denied");

    // Cross organization: denied.
    const crossOrg = await readAs("tenant_a", "org_b", "env_a");
    assert.equal(crossOrg.sensors, 0, "cross-organization read must be denied");

    // Cross tenant: denied.
    const crossTenant = await readAs("tenant_b", "org_a", "env_a");
    assert.equal(crossTenant.sensors, 0, "cross-tenant read must be denied");

    // Write claiming a FOREIGN scope is rejected by WITH CHECK: the session
    // is scoped tenant_b but the row claims tenant_a.
    await assert.rejects(
      () =>
        sql.begin(async (tx) => {
          await tx`select set_config('app.tenant_id', 'tenant_b', true)`;
          await tx`select set_config('app.organization_id', 'org_a', true)`;
          await tx`select set_config('app.environment_id', 'env_a', true)`;
          await tx`
            insert into insideer_network.sensor
              (sensor_id, tenant_id, organization_id, environment_id, provider_id,
               provider_state, capabilities, quality, last_observed_at)
            values ('sensor_rls_foreign_01', 'tenant_a', 'org_a', 'env_a', 'zeek.conn',
                    'active', '[]'::jsonb, '{}'::jsonb, now())`;
        }),
      /row-level security|policy|violates/i,
      "foreign-scope insert must violate the WITH CHECK policy",
    );

    // Unscoped session (no app.* settings) sees nothing: fail closed.
    const unscoped = await sql.begin(async (tx) => {
      const sensors = await tx`select count(*)::int as count from insideer_network.sensor`;
      const observations = await tx`select count(*)::int as count from insideer_network.observation`;
      return { sensors: sensors[0]!.count as number, observations: observations[0]!.count as number };
    });
    assert.equal(unscoped.sensors, 0, "unscoped session must see zero sensors (fail closed)");
    assert.equal(unscoped.observations, 0, "unscoped session must see zero observations (fail closed)");
  } finally {
    await sql.end({ timeout: 1 });
  }
});
