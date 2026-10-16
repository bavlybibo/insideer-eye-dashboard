import assert from "node:assert/strict";
import test from "node:test";
import { constantTimeEqualText } from "../../src/lib/security/constant-time.ts";

test("R12 constant-time text comparison accepts identical values", () => {
  assert.equal(constantTimeEqualText("state-value", "state-value"), true);
});

test("R12 constant-time text comparison rejects different same-length values", () => {
  assert.equal(constantTimeEqualText("state-value-a", "state-value-b"), false);
});

test("R12 constant-time text comparison safely handles different lengths", () => {
  assert.equal(constantTimeEqualText("short", "a much longer value"), false);
});
