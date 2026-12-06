import test from "node:test";
import assert from "node:assert/strict";
import { aggregateBehaviorDay, normalizeBehaviorEvent } from "../../src/lib/behavior-intelligence/telemetry.ts";
const scope = { tenantId: "t", organizationId: "o", environmentId: "e" };
const bindings = [{ ...scope, deviceId: "d", localActor: "SID-or-UID", userId: "directory-user", verified: true }];
const event = {
  ...scope,
  eventId: "a",
  deviceId: "d",
  userId: "SID-or-UID",
  occurredAt: "2026-12-05T12:00:00Z",
  eventType: "session_logon",
  truthState: "provider_observed",
  metadata: {},
};
test("raw endpoint identity requires explicit scoped directory binding", () => {
  assert.equal(normalizeBehaviorEvent(scope, event, []).status, "unresolved");
  assert.equal(normalizeBehaviorEvent(scope, event, bindings).userId, "directory-user");
  assert.equal(normalizeBehaviorEvent(scope, { ...event, userId: undefined }, bindings).status, "unresolved");
  assert.throws(() => normalizeBehaviorEvent(scope, { ...event, environmentId: "foreign" }, bindings));
});
test("snapshot, unobserved actor and simulated data are excluded", () => {
  for (const extra of [
    { truthState: "simulated" },
    { metadata: { observationMode: "snapshot" } },
    { metadata: { actorAttribution: "not_observed" } },
  ])
    assert.notEqual(normalizeBehaviorEvent(scope, { ...event, ...extra }, bindings).status, "mapped");
});
test("deduplication preserves true counts and missing providers remain unknown", () => {
  const out = aggregateBehaviorDay(
    scope,
    "directory-user",
    "2026-12-05",
    "Etc/UTC",
    "2026-12-06T00:01:00Z",
    [event, event],
    bindings,
    [],
  );
  assert.equal(out.observedCounts.logon_events, 1);
  assert.equal(out.row.counts.file_events, null);
  assert.equal(out.row.coverage.file_events, "missing");
  assert.equal(out.row.closed, true);
  assert.throws(() =>
    aggregateBehaviorDay(
      scope,
      "directory-user",
      "2026-12-05",
      "Etc/UTC",
      "2026-12-06T00:01:00Z",
      [event, { ...event, eventType: "file_created" }],
      bindings,
      [],
    ),
  );
});
test("only explicit whole-day provider evidence can establish observed zero", () => {
  const windows = ["logon_events", "file_events", "device_events"].map((category) => ({
    ...scope,
    userId: "directory-user",
    deviceId: "d",
    category,
    state: "complete",
    startUtc: "2026-12-05T00:00:00Z",
    endUtc: "2026-12-06T00:00:00Z",
    evidenceIds: ["provider-window"],
  }));
  const out = aggregateBehaviorDay(
    scope,
    "directory-user",
    "2026-12-05",
    "Etc/UTC",
    "2026-12-06T00:00:00Z",
    [event],
    bindings,
    windows,
  );
  assert.equal(out.row.counts.file_events, 0);
  assert.equal(out.row.counts.logon_events, 1);
  const partial = windows.map((w) => ({ ...w, endUtc: "2026-12-05T12:00:00Z" }));
  assert.equal(
    aggregateBehaviorDay(
      scope,
      "directory-user",
      "2026-12-05",
      "Etc/UTC",
      "2026-12-06T00:00:00Z",
      [event],
      bindings,
      partial,
    ).row.counts.file_events,
    null,
  );
});

test("coverage cannot cross subject or environment boundaries",()=>{
 const window={...scope,userId:"other-user",deviceId:"d",category:"file_events",state:"complete",startUtc:"2026-12-05T00:00:00Z",endUtc:"2026-12-06T00:00:00Z",evidenceIds:["e"]};
 assert.throws(()=>aggregateBehaviorDay(scope,"directory-user","2026-12-05","Etc/UTC","2026-12-06T00:00:00Z",[event],bindings,[window]));
});
test("foreground context and inotify observer identities cannot establish file actors",()=>{
 for(const metadata of [{processAttribution:"foreground_context_only"},{sourceProcessResolved:false}])
  assert.notEqual(normalizeBehaviorEvent(scope,{...event,eventType:"file_modified",metadata},bindings).status,"mapped");
});
