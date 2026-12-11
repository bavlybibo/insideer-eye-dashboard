import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import load from "../helpers/load-typescript.cjs";
const file = (p) => fileURLToPath(new URL("../../src/" + p, import.meta.url));
const scope = { tenantId: "fixture-t", organizationId: "fixture-o", environmentId: "fixture-e" };
const person = {
  ...scope,
  id: "fixture-operator",
  name: "Fixture",
  email: "operator@insideer.invalid",
  role: "it_admin",
};
function fixture({ role = "it_admin", signedIn = true, targetDeny = false } = {}) {
  const calls = [];
  const session = { user: { ...person, role }, session: { authenticationMethod: "local", mfaAuthenticated: false } };
  const mocks = {
    "@/lib/auth/session": { getCurrentAuthSession: async () => (signedIn ? session : null) },
    "@/config/tenant-defaults": { CONTROL_PLANE_ENVIRONMENTS: [] },
    "@/lib/api/service-account-auth": { authenticateServiceAccountRequest: async () => null },
    "@/services/iam/authorization.service": {
      iamAuthorizationMode: () => (targetDeny ? "TARGET" : "LEGACY"),
      compareAuthorization: async () => ({ target: { effect: "DENY" } }),
      enforcementAllows: (mode, legacy, target) => (mode === "TARGET" ? target === "ALLOW" : legacy),
    },
    "@/services/behavior-intelligence.service": {
      getBehaviorWorkspace: async (s) => {
        calls.push(["read", s]);
        return { status: "available", analyses: [] };
      },
      prepareBehaviorDay: async (...a) => {
        calls.push(["prepare", ...a]);
        return { state: "blocked" };
      },
      executeBehaviorJob: async (...a) => {
        calls.push(["run", ...a]);
        return { state: "pending" };
      },
    },
    "@/repositories/agent-control-plane.repository.factory": {
      getAgentControlPlaneRepository: () => ({ getAgentByDeviceId: async () => null }),
    },
    "@/repositories/behavior-source.repository": {
      bindBehaviorActor: async (...a) => {
        calls.push(["bind", ...a]);
        return {};
      },
    },
    "@/repositories/behavior-intelligence.repository": {
      appendBehaviorReview: async (...a) => {
        calls.push(["review", ...a]);
        return {};
      },
    },
  };
  return { route: load(file("app/api/behavior-intelligence/route.ts"), mocks), calls };
}
function request(body, headers = {}) {
  return new Request("http://127.0.0.1/api/behavior-intelligence", {
    method: body ? "POST" : "GET",
    headers: {
      ...(body
        ? { "content-type": "application/json", origin: "http://127.0.0.1", "sec-fetch-site": "same-origin" }
        : {}),
      ...headers,
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}
test("actual Behavior GET requires a session and risk.view before reading", async () => {
  for (const options of [{ signedIn: false }, { role: "employee" }, { targetDeny: true }]) {
    const f = fixture(options),
      response = await f.route.GET(request());
    assert.equal(response.status, options.signedIn === false ? 401 : 403);
    assert.equal(f.calls.length, 0);
  }
  const f = fixture();
  assert.equal((await f.route.GET(request())).status, 200);
  assert.deepEqual(f.calls, [["read", scope]]);
});
test("actual Behavior routes enforce environment and browser mutation boundaries", async () => {
  for (const [body, headers] of [
    [null, { "x-environment-id": "foreign-e" }],
    [{ operation: "prepare", userId: "u", date: "2026-12-01" }, { "x-environment-id": "foreign-e" }],
    [
      { operation: "prepare", userId: "u", date: "2026-12-01" },
      { origin: "https://foreign.invalid", "sec-fetch-site": "cross-site" },
    ],
  ]) {
    const f = fixture(),
      response = await f.route[body ? "POST" : "GET"](request(body, headers));
    assert.equal(response.status, 403);
    assert.equal(f.calls.length, 0);
  }
});
test("each mutation checks its actual operation permission and rejects unscoped device binding", async () => {
  for (const body of [
    { operation: "prepare", userId: "u", date: "2026-12-01" },
    { operation: "run", analysisId: "a" },
    { operation: "bind", proofEventId: "source-proof", deviceId: "foreign-device", localActor: "actor", userId: "u" },
    { operation: "review", analysisId: "a", disposition: "needs_context", note: "Retain observed evidence" },
  ]) {
    const denied = fixture({ role: "employee" });
    assert.equal((await denied.route.POST(request(body))).status, 403);
    assert.equal(denied.calls.length, 0);
  }
  const bound = fixture();
  assert.equal(
    (
      await bound.route.POST(
        request({
          operation: "bind",
          proofEventId: "source-proof",
          deviceId: "foreign-device",
          localActor: "actor",
          userId: "u",
        }),
      )
    ).status,
    404,
  );
  assert.equal(bound.calls.length, 0);
  const prepared = fixture();
  assert.equal(
    (await prepared.route.POST(request({ operation: "prepare", userId: "u", date: "2026-12-01" }))).status,
    200,
  );
  assert.deepEqual(prepared.calls, [["prepare", scope, "u", "2026-12-01"]]);
});
test("malformed operation cannot reach preparation inference binding or review", async () => {
  for (const body of [
    { operation: "run", analysisId: "a", environmentId: "foreign" },
    { operation: "unknown" },
    { operation: "review", analysisId: "a", disposition: "auto_respond", note: "x" },
  ]) {
    const f = fixture();
    assert.equal((await f.route.POST(request(body))).status, 422);
    assert.equal(f.calls.length, 0);
  }
});

test("actual internal Behavior route requires scheduler authority and independently enabled work", async () => {
  const previous = {
    token: process.env.PLATFORM_SCHEDULER_TOKEN,
    inference: process.env.BEHAVIOR_INFERENCE_ENABLED,
    prepare: process.env.BEHAVIOR_AUTO_PREPARE_ENABLED,
  };
  const token = "fixture-only-scheduler-token-00000001";
  process.env.PLATFORM_SCHEDULER_TOKEN = token;
  process.env.BEHAVIOR_INFERENCE_ENABLED = "0";
  process.env.BEHAVIOR_AUTO_PREPARE_ENABLED = "0";
  let calls = 0;
  try {
    const route = load(file("app/api/internal/behavior-intelligence/run/route.ts"), {
      "@/repositories/behavior-intelligence-scheduler.repository": {
        dueBehaviorJobs: async () => {
          calls++;
          return [];
        },
      },
      "@/services/behavior-intelligence.service": {
        prepareScheduledBehaviorDays: async () => {
          calls++;
          return { status: "fixture", prepared: 0 };
        },
        executeBehaviorJob: async () => {
          throw Error("NO_MODEL_EXECUTION_ALLOWED");
        },
      },
    });
    const request = (token) =>
      new Request("http://127.0.0.1/api/internal/behavior-intelligence/run", {
        method: "POST",
        headers: token ? { authorization: "Bearer " + token } : {},
      });
    for (const invalid of [undefined, "incorrect-token"])
      assert.equal((await route.POST(request(invalid))).status, 401);
    assert.equal((await route.POST(request(token))).status, 409);
    assert.equal(calls, 0);
    process.env.BEHAVIOR_AUTO_PREPARE_ENABLED = "1";
    assert.equal((await route.POST(request(token))).status, 200);
    assert.equal(calls, 1);
  } finally {
    for (const [key, value] of [
      ["PLATFORM_SCHEDULER_TOKEN", previous.token],
      ["BEHAVIOR_INFERENCE_ENABLED", previous.inference],
      ["BEHAVIOR_AUTO_PREPARE_ENABLED", previous.prepare],
    ]) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
