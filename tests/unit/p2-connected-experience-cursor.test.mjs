import assert from "node:assert/strict";
import test from "node:test";
import { adaptiveSupportPollDelayMs, classifySupportCursor, normalizeSupportCursor } from "../../src/domain/agent-support-delta.ts";

test("support delta accepts an empty never-advanced stream at cursor zero", () => {
  assert.deepEqual(classifySupportCursor({ requested: "0", minimumRetained: null, maximumRetained: null }), {
    continuity: "continuous",
    cursor: 0,
  });
});

test("support delta requires a snapshot for initial, malformed and future cursors", () => {
  assert.deepEqual(classifySupportCursor({ requested: "0", minimumRetained: 11, maximumRetained: 20 }), {
    continuity: "snapshot_required", cursor: 20, resetReason: "initial_snapshot",
  });
  assert.deepEqual(classifySupportCursor({ requested: "abc", minimumRetained: 11, maximumRetained: 20 }), {
    continuity: "snapshot_required", cursor: 20, resetReason: "malformed_cursor",
  });
  assert.deepEqual(classifySupportCursor({ requested: "21", minimumRetained: 11, maximumRetained: 20 }), {
    continuity: "snapshot_required", cursor: 20, resetReason: "future_cursor",
  });
});

test("support delta detects retained-log discontinuity even after all rows expire", () => {
  assert.deepEqual(classifySupportCursor({ requested: "9", minimumRetained: 11, maximumRetained: 20 }), {
    continuity: "snapshot_required", cursor: 20, resetReason: "expired_cursor",
  });
  assert.deepEqual(classifySupportCursor({ requested: "19", minimumRetained: null, maximumRetained: 20 }), {
    continuity: "snapshot_required", cursor: 20, resetReason: "expired_cursor",
  });
  assert.deepEqual(classifySupportCursor({ requested: "20", minimumRetained: null, maximumRetained: 20 }), {
    continuity: "continuous", cursor: 20,
  });
});

test("support delta normalizes safe decimal cursors and bounds adaptive polling", () => {
  assert.equal(normalizeSupportCursor("42"), 42);
  assert.equal(normalizeSupportCursor("-1"), undefined);
  assert.equal(normalizeSupportCursor(String(Number.MAX_SAFE_INTEGER + 1)), undefined);
  assert.deepEqual([0,1,2,3,99].map(adaptiveSupportPollDelayMs), [250,500,1000,2000,2000]);
});
