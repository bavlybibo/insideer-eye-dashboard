import "server-only";

import type { Sql } from "postgres";

function boundedMilliseconds(value: number, fallback: number, maximum: number) {
  const normalized = Math.trunc(value);
  if (!Number.isFinite(normalized) || normalized < 0) return fallback;
  return Math.min(normalized, maximum);
}

/**
 * PostgreSQL-backed authoritative wall clock for distributed scheduling decisions.
 *
 * Application clocks remain acceptable for local elapsed-time measurement and UI-only
 * timestamps. Any timestamp that decides cross-process eligibility, retry, lease expiry,
 * or reclaim must come from this primitive (or equivalent SQL using now()).
 */
export class DbClock {
  constructor(private readonly sql: Sql) {}

  async nowIso() {
    const rows = await this.sql<{ value: string }[]>`select now()::text as value`;
    if (!rows[0]?.value) throw new Error("Database clock did not return a current timestamp.");
    return new Date(rows[0].value).toISOString();
  }

  async afterMillisecondsIso(milliseconds: number, options?: { fallbackMs?: number; maximumMs?: number }) {
    const delayMs = boundedMilliseconds(
      milliseconds,
      options?.fallbackMs ?? 0,
      options?.maximumMs ?? 7 * 24 * 60 * 60_000,
    );
    const rows = await this.sql<{ value: string }[]>`
      select (now() + (${delayMs} * interval '1 millisecond'))::text as value
    `;
    if (!rows[0]?.value) throw new Error("Database clock did not return a scheduled timestamp.");
    return new Date(rows[0].value).toISOString();
  }

  async nowAndAfterMilliseconds(milliseconds: number, options?: { fallbackMs?: number; maximumMs?: number }) {
    const delayMs = boundedMilliseconds(
      milliseconds,
      options?.fallbackMs ?? 0,
      options?.maximumMs ?? 7 * 24 * 60 * 60_000,
    );
    const rows = await this.sql<{ now_value: string; scheduled_value: string }[]>`
      select now()::text as now_value,
        (now() + (${delayMs} * interval '1 millisecond'))::text as scheduled_value
    `;
    const row = rows[0];
    if (!row) throw new Error("Database clock did not return scheduling timestamps.");
    return {
      now: new Date(row.now_value).toISOString(),
      scheduledAt: new Date(row.scheduled_value).toISOString(),
    };
  }
}

export function dbClock(sql: Sql) {
  return new DbClock(sql);
}
