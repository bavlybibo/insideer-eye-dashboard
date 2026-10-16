export function sameOriginContinuationUrl(baseUrl: string, cursor: string | undefined, initialPath: string) {
  const base = new URL(baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`);
  if (!cursor) return new URL(initialPath, base).toString();
  const next = new URL(cursor, base);
  if (next.origin !== base.origin) throw new Error("Provider continuation cursor changed origin.");
  if (next.username || next.password || next.hash) throw new Error("Provider continuation cursor is not safe.");
  return next.toString();
}

/**
 * Pure continuation decision. It deliberately returns a delay rather than a wall-clock
 * timestamp so the persistence layer can schedule against PostgreSQL now().
 */
export function connectorCheckpoint(input: {
  cursor?: string;
  eventCount: number;
  scheduleMinutes: number;
}) {
  const complete = !input.cursor;
  return {
    complete,
    cursor: input.cursor,
    health: input.eventCount ? "healthy" as const : "no_data" as const,
    nextSyncDelayMs: complete ? input.scheduleMinutes * 60_000 : 1_000,
    markSuccess: complete,
  };
}
