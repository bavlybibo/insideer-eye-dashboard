import test from "node:test";
import assert from "node:assert/strict";
import {
  summarizeBehaviorReview,
  selectBehaviorAnalysis,
  analysisHref,
} from "../../src/features/behavior-intelligence/presentation.ts";
import { filterNetworkObservations } from "../../src/features/network-live/investigation.ts";
import { defaultWorkspaceDisplayMode } from "../../src/types/experience.ts";
const row = (id, provenance, alert = true) => ({
  id,
  user_id: "person-a",
  analysis_date: "2026-12-01",
  state: "completed",
  record: { provenance, endpointIds: ["endpoint-a"], prediction: { rawScore: 0.99, alert } },
});
const workspace = (analyses, reviews = []) => ({ analyses, reviews });
test("controlled and unattributed scores never become native operating signals", () => {
  const value = summarizeBehaviorReview(
    workspace([
      row("native", "native_telemetry"),
      row("controlled", "controlled_test_input"),
      row("unknown", undefined),
    ]),
  );
  assert.deepEqual(
    value.needsReview.map((r) => r.id),
    ["native"],
  );
  assert.equal(value.controlled.length, 1);
  assert.equal(value.unattributed.length, 1);
});
test("review queue uses latest retained disposition, independent of input ordering", () => {
  const reviews = [
    { analysis_id: "a", disposition: "needs_context", created_at: "2026-12-02T00:00:00Z" },
    { analysis_id: "a", disposition: "benign_anomaly", created_at: "2026-12-03T00:00:00Z" },
  ];
  assert.equal(
    summarizeBehaviorReview(workspace([row("a", "native_telemetry")], reviews.toReversed())).needsReview.length,
    0,
  );
  reviews.push({ analysis_id: "a", disposition: "escalate_for_review", created_at: "2026-12-04T00:00:00Z" });
  assert.equal(summarizeBehaviorReview(workspace([row("a", "native_telemetry")], reviews)).needsReview.length, 1);
});
test("failed and nonfinite predictions cannot be scored activity", () => {
  const bad = row("bad", "native_telemetry");
  bad.record.prediction.rawScore = NaN;
  const failed = { ...row("failed", "native_telemetry"), state: "failed" };
  const value = summarizeBehaviorReview(workspace([bad, failed]));
  assert.equal(value.native.length, 0);
  assert.equal(value.blocked.length, 1);
});
test("identity and endpoint investigation filters use exact bindings and honor selection", () => {
  const a = row("a", "native_telemetry"),
    b = { ...row("b", "native_telemetry"), user_id: "person-ab" };
  assert.deepEqual(
    selectBehaviorAnalysis([a, b], "a", "2026", { userId: "person-a", endpointId: "endpoint-a" }).visible.map(
      (r) => r.id,
    ),
    ["a"],
  );
  assert.equal(selectBehaviorAnalysis([a, b], "a", "", { endpointId: "endpoint" }).current, undefined);
  assert.equal(selectBehaviorAnalysis([a, b], "b", "").current.id, "b");
  assert.equal(analysisHref("id&user=other"), "/behavior-intelligence?analysis=id%26user%3Dother");
});
const paths = [
  {
    destination: "example.invalid",
    processName: "browser",
    deviceId: "linux-one",
    protocol: "TCP",
    remotePort: 443,
    addressScope: "public",
    severity: "high",
  },
  {
    destination: "10.0.0.2",
    processName: "worker",
    deviceId: "windows-one",
    protocol: "udp",
    addressScope: "private",
    severity: "info",
  },
  { destination: "unknown", processName: "other", severity: "info" },
];
const filter = { query: "", protocol: "", scope: "", reviewOnly: false };
test("network filters intersect process endpoint destination protocol and review evidence", () => {
  assert.deepEqual(
    filterNetworkObservations(paths, {
      ...filter,
      query: "linux-one",
      protocol: "tcp",
      scope: "public",
      reviewOnly: true,
    }),
    [paths[0]],
  );
  assert.deepEqual(filterNetworkObservations(paths, { ...filter, query: "443", protocol: "udp" }), []);
  assert.deepEqual(filterNetworkObservations(paths, { ...filter, scope: "unknown" }), [paths[2]]);
  assert.equal(paths.length, 3);
});
test("all roles start comfortable; dense remains an explicit preference", () => {
  for (const role of ["super_admin", "it_admin", "soc_analyst", "it_operator", "employee"])
    assert.equal(defaultWorkspaceDisplayMode(role), "immersive");
});
