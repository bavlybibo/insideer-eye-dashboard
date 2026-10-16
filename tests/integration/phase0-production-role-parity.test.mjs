import assert from "node:assert/strict";
import { after, test } from "node:test";

import { openSchedulerTestDatabase, openTestDatabase } from "./helpers/database.mjs";

const runtime = openTestDatabase();
const scheduler = openSchedulerTestDatabase();
after(async () => {
  await Promise.all([runtime.end(), scheduler.end()]);
});

test("Phase 0 runtime role matches production RLS and append-only posture", async () => {
  const [role] = await runtime`select rolsuper, rolbypassrls from pg_roles where rolname=current_user`;
  assert.equal(role.rolsuper, false);
  assert.equal(role.rolbypassrls, false);
  const [priv] = await runtime`
    select
      has_table_privilege(current_user,'security_audit_events','UPDATE') as audit_update,
      has_table_privilege(current_user,'security_audit_events','DELETE') as audit_delete,
      has_table_privilege(current_user,'platform_table_classification','INSERT') as classification_insert
  `;
  assert.equal(priv.audit_update, false);
  assert.equal(priv.audit_delete, false);
  assert.equal(priv.classification_insert, false);
});

test("Phase 0 scheduler role is routing-only despite BYPASSRLS", async () => {
  const [role] = await scheduler`select rolsuper, rolbypassrls from pg_roles where rolname=current_user`;
  assert.equal(role.rolsuper, false);
  assert.equal(role.rolbypassrls, true);
  const [priv] = await scheduler`
    select
      has_table_privilege(current_user,'detection_rule_schedule_index','SELECT') as detection_route,
      has_table_privilege(current_user,'remediation_provider_queue_index','UPDATE') as remediation_route,
      has_table_privilege(current_user,'telemetry_processing_recovery_index','SELECT') as telemetry_recovery_route,
      has_table_privilege(current_user,'telemetry_processing_recovery_index','UPDATE') as telemetry_recovery_update,
      has_table_privilege(current_user,'telemetry_processing_state','SELECT') as processing_state_read,
      has_table_privilege(current_user,'telemetry_events','SELECT') as telemetry_read,
      has_table_privilege(current_user,'insider_incidents','SELECT') as incident_read
  `;
  assert.equal(priv.detection_route, true);
  assert.equal(priv.remediation_route, true);
  assert.equal(priv.telemetry_recovery_route, true);
  assert.equal(priv.telemetry_recovery_update, true);
  assert.equal(priv.processing_state_read, false);
  assert.equal(priv.telemetry_read, false);
  assert.equal(priv.incident_read, false);
});
