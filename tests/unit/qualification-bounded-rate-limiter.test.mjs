import assert from "node:assert/strict";
import { test } from "node:test";

import { BoundedRateLimiter } from "../../src/lib/security/bounded-rate-limiter.ts";

test("request-controlled key cardinality remains bounded", () => {
  const limiter = new BoundedRateLimiter(64, 8);
  for (let i = 0; i < 10_000; i += 1) limiter.check(`spoof-${i}`, { windowMs: 60_000, maximum: 10 }, 1_000 + i);
  assert.ok(limiter.size() <= 64);
});

test("burst limit and recovery follow the fixed window", () => {
  const limiter = new BoundedRateLimiter(64);
  assert.equal(limiter.check("client", { windowMs: 1_000, maximum: 2 }, 0).ok, true);
  assert.equal(limiter.check("client", { windowMs: 1_000, maximum: 2 }, 10).ok, true);
  assert.equal(limiter.check("client", { windowMs: 1_000, maximum: 2 }, 20).ok, false);
  assert.equal(limiter.check("client", { windowMs: 1_000, maximum: 2 }, 1_001).ok, true);
});
