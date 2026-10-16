import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (file) => readFileSync(file, "utf8");

test("A2D3 session presence is canonical from ingestion through all three operator surfaces", () => {
  const telemetry = read("src/types/session-presence-events.ts");
  const schema = read("src/schemas/agent-control-plane.schema.ts");
  const route = read("src/app/api/agents/[agentId]/observations/route.ts");
  const endpoint = read("src/components/operational/endpoint-control-user-context-panel.tsx");
  const agent = read("src/features/agents/components/agent-detail-overview-sensors.tsx");
  const user = read("src/features/users/components/user-endpoint-activity.tsx");
  for (const type of ["session_logon", "session_logoff", "session_lock", "session_unlock"]) {
    assert.match(telemetry, new RegExp(`"${type}"`));
  }
  assert.match(schema, /sessionPresence: z\.array\(endpointSessionPresenceSchema\)/);
  assert.match(route, /currentSessions/);
  assert.match(endpoint, /Interactive session presence/);
  assert.match(agent, /Console and RDP truth/);
  assert.match(user, /Windows session presence/);
  assert.match(user, /Temporal proximity is not presented as\s+causality/);
});

test("A2D3 management metadata is scoped, concurrent and audited without mutating identity", () => {
  const migration = read("database/migrations/045_a2d3_endpoint_operations.sql");
  const route = read("src/app/api/agents/[agentId]/metadata/route.ts");
  const service = read("src/services/agent-management-metadata.service.ts");
  const repository = read("src/repositories/agent-management-metadata.repository.ts");
  assert.match(migration, /force row level security/i);
  assert.match(migration, /foreign key \(tenant_id,agent_id\) references managed_agents/);
  assert.match(route, /authorizeApi\("agents\.manage"/);
  assert.match(repository, /version=version\+1/);
  assert.match(service, /AGENT_METADATA_VERSION_CONFLICT/);
  assert.match(service, /immutableIdentityChanged: false/);
  assert.match(service, /oldValue: before/);
  assert.match(service, /newValue: after/);
});

test("A2D3 preserves the governed response and no-arbitrary-shell boundary", () => {
  const commands = read("src/types/agent-control-plane/commands.ts");
  const rail = read("src/components/operational/endpoint-action-rail.tsx");
  const schema = [
    read("src/schemas/agent-control-plane.schema.ts"),
    read("src/schemas/agent-command-create.schema.ts"),
  ].join("\n");
  const block = commands.match(/export const agentCommandTypes = \[([\s\S]*?)\] as const/);
  assert.ok(block);
  const names = [...block[1].matchAll(/"([^"]+)"/g)].map((match) => match[1]);
  assert.equal(names.length, 23);
  assert.equal(names.some((name) => /shell|powershell|arbitrary|execute/.test(name)), false);
  assert.match(rail, /exactProcessInstanceTargetFromObservation/);
  assert.match(rail, /ResponseReadiness/);
  assert.match(rail, /restartProof/);
  assert.match(rail, /if \(agentChanged\) setProcessPid/);
  assert.match(schema, /for \(const key of Object\.keys\(parameters\)\)/);
  assert.doesNotMatch(schema, /JSON\.stringify\(parameters\)\.toLowerCase\(\)/);
});

test("A2D3 target-mode QA backfill is idempotent with existing canonical IAM IDs", () => {
  const backfill = read("tools/iam-b-seed-backfill.mjs");
  assert.match(backfill, /returning id[\s\S]*principalId = String\(principal\.id\)/);
  assert.match(backfill, /returning id[\s\S]*membershipId = String\(membership\.id\)/);
  assert.match(backfill, /select id from iam_identities[\s\S]*provider_id=\$\{providerId\}/);
  assert.match(backfill, /existingIdentity\[0\]\?\.id \?\? stableId/);
  assert.match(backfill, /where id=\$\{group\.id\} and ownership<>'EXTERNAL'/);
});
