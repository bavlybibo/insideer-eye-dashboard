export type RateLimitEntry = { startedAt: number; count: number; lastAt: number; expiresAt: number };

export class BoundedRateLimiter {
  private readonly store = new Map<string, RateLimitEntry>();
  private calls = 0;
  private readonly maximumKeys: number;
  private readonly cleanupInterval: number;

  constructor(maximumKeys = 4096, cleanupInterval = 256) {
    if (!Number.isInteger(maximumKeys) || maximumKeys < 64 || maximumKeys > 65_536) throw new Error("maximumKeys is out of range");
    this.maximumKeys = maximumKeys;
    this.cleanupInterval = cleanupInterval;
  }

  check(key: string, options: { windowMs: number; maximum: number; minimumIntervalMs?: number }, now = Date.now()) {
    if (!key || key.length > 512) return { ok: false as const, retryAfterSeconds: 1 };
    this.calls += 1;
    if (this.calls % this.cleanupInterval === 0) this.sweep(now);
    const current = this.store.get(key);
    if (!current || current.expiresAt <= now || now - current.startedAt >= options.windowMs) {
      if (current) this.store.delete(key);
      this.makeRoom(now);
      this.store.set(key, { startedAt: now, count: 1, lastAt: now, expiresAt: now + options.windowMs });
      return { ok: true as const };
    }
    this.store.delete(key);
    this.store.set(key, current);
    if (options.minimumIntervalMs && now - current.lastAt < options.minimumIntervalMs) {
      return { ok: false as const, retryAfterSeconds: Math.max(1, Math.ceil((options.minimumIntervalMs - (now - current.lastAt)) / 1000)) };
    }
    if (current.count >= options.maximum) {
      return { ok: false as const, retryAfterSeconds: Math.max(1, Math.ceil((current.expiresAt - now) / 1000)) };
    }
    current.count += 1;
    current.lastAt = now;
    return { ok: true as const };
  }

  size() { return this.store.size; }
  clear() { this.store.clear(); this.calls = 0; }

  private sweep(now: number) {
    for (const [key, entry] of this.store) if (entry.expiresAt <= now) this.store.delete(key);
  }

  private makeRoom(now: number) {
    if (this.store.size < this.maximumKeys) return;
    this.sweep(now);
    while (this.store.size >= this.maximumKeys) {
      const oldest = this.store.keys().next().value as string | undefined;
      if (!oldest) break;
      this.store.delete(oldest);
    }
  }
}
