import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import { canonicalPolicyPayload, policyPayloadSha256 } from "../../src/domain/agents/policy-authority.ts";

test("policy authority hashing matches recursive canonical object ordering and omits authority", () => {
  const left = {
    z: 1,
    authority: { receiptId: "ignored" },
    array: [{ b: 2, a: 1 }],
    a: { z: 2, a: 1 },
  };
  const right = {
    a: { a: 1, z: 2 },
    array: [{ a: 1, b: 2 }],
    z: 1,
    authority: { receiptId: "also-ignored" },
  };
  assert.equal(canonicalPolicyPayload(left), '{"a":{"a":1,"z":2},"array":[{"a":1,"b":2}],"z":1}');
  assert.equal(policyPayloadSha256(left), policyPayloadSha256(right));
  assert.notEqual(policyPayloadSha256(left), policyPayloadSha256({ ...right, z: 2 }));
});

test("A2D1 heartbeat compatibility, A2D3.2 1.3 extension, receipt v2 and structured quality remain wired end to end", () => {
  const schema = fs.readFileSync("src/schemas/agent-control-plane.schema.ts", "utf8");
  const heartbeat = fs.readFileSync("src/services/agent-control-plane/heartbeat.service.ts", "utf8");
  const receiptSchema = fs.readFileSync("src/schemas/connected-experience.schema.ts", "utf8");
  const migration = fs.readFileSync("database/migrations/043_a2d1_authority_receipts_and_endpoint_queries.sql", "utf8");

  assert.match(schema, /schemaVersion:\s*z\.enum\(\["1\.0", "1\.1", "1\.2", "1\.3"\]\)/);
  for (const field of [
    "provider",
    "collectionMode",
    "coverage",
    "coverageScopeId",
    "providers",
    "lastProviderAt",
    "lastEventAt",
    "lastStateTransitionAt",
    "providerGeneration",
    "edgeChannelDropped",
    "nativeEventsLost",
    "nativeRealtimeBuffersLost",
    "nativeLogBuffersLost",
    "nativeLossTelemetry",
    "lastLossAt",
    "droppedEvents",
    "restartCount",
    "detail",
  ]) {
    assert.match(schema, new RegExp(field));
  }
  assert.match(heartbeat, /protocol:\s*HEARTBEAT_RECEIPT_PROTOCOL/);
  assert.match(heartbeat, /receiptId:/);
  assert.match(heartbeat, /expiresAt:/);
  assert.match(receiptSchema, /protocol:\s*z\.literal\("authority-bound-v2"\)/);
  assert.match(migration, /create table if not exists agent_authority_receipts/i);
  assert.match(migration, /enable row level security/i);
  assert.match(migration, /force row level security/i);
});

test("A2D1 endpoint observations use scoped paged queries and explicit current-process reconciliation", () => {
  const store = fs.readFileSync("src/repositories/postgres-insider-risk/telemetry-store.ts", "utf8");
  const route = fs.readFileSync("src/app/api/agents/[agentId]/observations/route.ts", "utf8");
  const ui = ["endpoint-control-details.tsx", "endpoint-control-process-panel.tsx"]
    .map((file) => fs.readFileSync(`src/components/operational/${file}`, "utf8"))
    .join("\\n");
  const preview = fs.readFileSync("src/services/endpoint-intelligence/activity.ts", "utf8");

  assert.match(store, /tenant_id=\$\{scope\.tenantId\}/);
  assert.match(store, /organization_id=\$\{scope\.organizationId\}/);
  assert.match(store, /environment_id=\$\{scope\.environmentId\}/);
  assert.match(store, /record->>'deviceId'=\$\{deviceId\}/);
  assert.match(store, /distinct on \(process_key\)/);
  assert.match(store, /'pid:' \|\| \(record#>>'\{process,pid\}'\)/);
  assert.match(store, /count\(\*\) over\(\)/);
  assert.match(route, /authorizeApi\("agents\.view"/);
  assert.match(route, /process_current/);
  assert.match(route, /process_history/);
  assert.match(ui, /Current snapshot/);
  assert.match(ui, /Event history/);
  assert.match(ui, /Exact-instance response uses the process entity ID/);
  assert.doesNotMatch(preview, /\.slice\(0, 40\)/);
  assert.doesNotMatch(preview, /\.slice\(0, 60\)/);
});

test("A2D1 Endpoint Control binds identity and activity to their correct authorities", () => {
  const page = fs.readFileSync("src/app/(platform)/endpoint-control/page.tsx", "utf8");
  const workspace = fs.readFileSync("src/components/operational/endpoint-control-workspace.tsx", "utf8");
  const header = fs.readFileSync("src/components/operational/endpoint-control-header.tsx", "utf8");
  const details = fs.readFileSync("src/components/operational/endpoint-control-details.tsx", "utf8");

  assert.match(page, /buildEndpointActivity/);
  assert.match(page, /eventsByDevice/);
  assert.match(page, /endpointActivities=\{endpointActivities\}/);
  assert.match(workspace, /function attributedUser/);
  assert.match(workspace, /user\.email\.toLowerCase\(\) === owner/);
  assert.match(workspace, /activity: endpointActivities\[agent\.deviceId\]/);
  assert.match(header, /\["Enrollment owner", agent\.owner/);
  assert.match(details, /const \{ agent, activity \} = selection/);
  assert.doesNotMatch(details, /user\?\.endpointActivity/);
});

test("A2D1 operational surfaces preserve the baseline and expose the A2D3 session sensor", () => {
  const sensors = fs.readFileSync("src/features/agents/components/agent-sensor-visualization.tsx", "utf8");
  const endpointPolicy = fs.readFileSync("src/components/operational/endpoint-control-tab-panels.tsx", "utf8");

  assert.match(sensors, /export function canonicalAgentSensors/);
  assert.match(sensors, /"session_presence"/);
  assert.match(sensors, /=== "healthy" \? "active" : observed\.state/);
  assert.match(endpointPolicy, /canonicalAgentSensors\(agent\.sensorStates\)/);
  assert.match(endpointPolicy, /\{active\}\/\{sensors\.length\} active/);
  assert.match(endpointPolicy, /sensors\.map\(\(sensor\)/);
});
