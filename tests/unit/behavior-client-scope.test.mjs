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
