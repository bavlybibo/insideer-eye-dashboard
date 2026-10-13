import assert from "node:assert/strict";
import test from "node:test";

import { normalizeTelemetryLeaseMs, telemetryLeaseDeadlineIso } from "../../src/domain/truth/telemetry-processing.ts";

test("Phase 0C.1 lease duration normalization rejects arbitrary invalid expiry inputs", () => {
  assert.equal(normalizeTelemetryLeaseMs(300_000.9), 300_000);
  assert.throws(() => normalizeTelemetryLeaseMs(0), /positive finite number/);
  assert.throws(() => normalizeTelemetryLeaseMs(Number.POSITIVE_INFINITY), /positive finite number/);
});

test("Phase 0C.1 development lease deadline is derived from duration and injected local clock", () => {
  const nowMs = Date.UTC(2026, 8, 10, 12, 0, 0);
  assert.equal(
    telemetryLeaseDeadlineIso(300_000, nowMs),
    new Date(nowMs + 300_000).toISOString(),
  );
});
