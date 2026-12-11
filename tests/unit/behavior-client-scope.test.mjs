import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import load from "../helpers/load-typescript.cjs";
const file = (p) => fileURLToPath(new URL("../../src/" + p, import.meta.url));
test("central client preserves explicit environment despite stale legacy browser storage", async () => {
  const oldFetch = globalThis.fetch,
    oldWindow = globalThis.window;
  let received;
  globalThis.window = { sessionStorage: {} };
  globalThis.fetch = async (_url, options) => {
    received = options;
    return Response.json({ data: { status: "available" }, meta: { scope: { environmentId: "selected-e" } } });
  };
  try {
    const client = load(file("services/behavior-intelligence.client.ts"), {
      "@/lib/browser-storage": { safeStorageGet: () => "stale-e" },
    });
    assert.equal((await client.readBehaviorWorkspace("selected-e")).status, "available");
    assert.equal(received.headers.get("x-environment-id"), "selected-e");
  } finally {
    globalThis.fetch = oldFetch;
    if (oldWindow === undefined) delete globalThis.window;
    else globalThis.window = oldWindow;
  }
});
test("behavior client rejects mismatched response scope rather than displaying it", async () => {
  const client = load(file("services/behavior-intelligence.client.ts"), {
    "@/services/http-client": {
      apiRequest: async () => ({ data: { status: "available" }, meta: { scope: { environmentId: "foreign-e" } } }),
      ApiError: class extends Error {
        constructor(message, status, code) {
          super(message);
          this.status = status;
          this.code = code;
        }
      },
    },
  });
  await assert.rejects(
    () => client.readBehaviorWorkspace("selected-e"),
    (error) => error.code === "SCOPE_MISMATCH",
  );
  await assert.rejects(
    () => client.mutateBehaviorWorkspace("selected-e", { operation: "review" }),
    (error) => error.code === "SCOPE_MISMATCH",
  );
});

test("behavior prerequisite errors preserve the actual server reason without a mutation retry", async () => {
  const previousFetch = globalThis.fetch;
  let requests = 0;
  const scope = { tenantId: "fixture-t", organizationId: "fixture-o", environmentId: "selected-e" };
  globalThis.fetch = async () => {
    requests++;
    return Response.json(
      {
        error: { code: "STATE_CONFLICT", message: "BEHAVIOR_DIRECTORY_IDENTITY_NOT_FOUND" },
        meta: {
          requestId: "fixture-request",
          correlationId: "fixture-correlation",
          timestamp: "2026-12-11T00:00:00Z",
          source: "backend-core",
          apiVersion: "2026-08-10",
          scope,
        },
      },
      { status: 503 },
    );
  };
  try {
    const client = load(file("services/behavior-intelligence.client.ts"));
    await assert.rejects(
      () =>
        client.mutateBehaviorWorkspace("selected-e", {
          operation: "prepare",
          userId: "unbound-local-subject",
          date: "2026-12-10",
        }),
      (e) =>
        e.message === "BEHAVIOR_DIRECTORY_IDENTITY_NOT_FOUND" &&
        e.code === "STATE_CONFLICT" &&
        e.status === 503 &&
        e.correlationId === "fixture-correlation",
    );
    assert.equal(requests, 1);
  } finally {
    globalThis.fetch = previousFetch;
  }
});
