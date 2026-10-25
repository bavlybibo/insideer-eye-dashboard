import { createHash } from "node:crypto";
import { networkFailure } from "@/lib/network-sensor/errors";

export function networkAdmissionLimiter() {
  const buckets = new Map<string, { window: number; count: number }>();
  let currentWindow = -1, total = 0;
  let inFlight = 0;
  return (authorization: string, now = Date.now()) => {
    const window = Math.floor(now / 60_000);
    if (window !== currentWindow) { buckets.clear(); total = 0; currentWindow = window; }
    if (++total > 4096 || authorization.length > 2048) networkFailure("RATE_LIMITED", 429, "Network admission budget exhausted.");
    if (inFlight >= 16) networkFailure("RATE_LIMITED", 429, "Network concurrent request budget exhausted.");
    const key = createHash("sha256").update(authorization).digest("hex");
    if (!buckets.has(key) && buckets.size >= 1024) networkFailure("RATE_LIMITED", 429, "Network admission capacity exhausted.");
    const bucket = buckets.get(key) ?? { window, count: 0 };
    if (++bucket.count > 120) networkFailure("RATE_LIMITED", 429, "Network admission rate exceeded.");
    buckets.set(key, bucket);
    inFlight += 1;
    let released = false;
    return () => { if (!released) { released = true; inFlight -= 1; } };
  };
}
