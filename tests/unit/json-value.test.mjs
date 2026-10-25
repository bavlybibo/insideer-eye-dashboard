import assert from "node:assert/strict";
import test from "node:test";

import { toJsonValue } from "../../src/lib/json-value.ts";

test("JSON persistence normalization preserves nested values and omits object undefined fields", () => {
  assert.deepEqual(
    toJsonValue({ state: "ready", nested: { count: 2, omitted: undefined }, values: [true, undefined] }),
    {
      state: "ready",
      nested: { count: 2 },
      values: [true, null],
    },
  );
});

test("JSON persistence normalization rejects unsupported values", () => {
  assert.throws(() => toJsonValue({ unsafe: 1n }), /not JSON-serializable/);
  assert.throws(() => toJsonValue(() => undefined), /not JSON-serializable/);
});
