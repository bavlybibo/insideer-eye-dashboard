import "server-only";

import { BoundedRateLimiter } from "@/lib/security/bounded-rate-limiter";

const state = globalThis as typeof globalThis & { __insideerEyeAgentRateLimiter?: BoundedRateLimiter };
function limiter() { state.__insideerEyeAgentRateLimiter ??= new BoundedRateLimiter(4096); return state.__insideerEyeAgentRateLimiter; }

export function checkAgentRateLimit(
  key: string,
  options: { windowMs: number; maximum: number; minimumIntervalMs?: number },
) {
  return limiter().check(key, options);
}

export function agentRateLimitStoreSizeForTest() { return limiter().size(); }
export function resetAgentRateLimitForTest() { limiter().clear(); }
