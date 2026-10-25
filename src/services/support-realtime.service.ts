import "server-only";

import { loadSupportRealtimeEvents, pruneAndReadSupportRealtimeCursor } from "@/repositories/support/support-realtime.repository";
import type { EntityScope } from "@/types/tenancy";

const MAX_EVENT_BATCH = 100;

function normalizeSequence(value?: string) {
  if (!value || !/^\d{1,20}$/.test(value)) return undefined;
  try {
    return BigInt(value).toString();
  } catch {
    return undefined;
  }
}

export async function prepareSupportRealtimeCursor(scope: EntityScope, requested?: string) {
  const normalized = normalizeSequence(requested);
  if (normalized) return normalized;
  return pruneAndReadSupportRealtimeCursor(scope);
}

export async function readSupportRealtimeEvents(scope: EntityScope, after: string, limit = MAX_EVENT_BATCH) {
  const cursor = normalizeSequence(after) ?? "0";
  const boundedLimit = Math.max(1, Math.min(MAX_EVENT_BATCH, Math.floor(limit)));
  return loadSupportRealtimeEvents(scope, cursor, boundedLimit);
}
