import { createHash } from "node:crypto";
import { z } from "zod";
import type { BehaviorScope } from "./features.ts";
import type { DayCoverage } from "./telemetry.ts";

const hash = z.string().regex(/^[a-f0-9]{64}$/);
const instant = z.string().datetime({ offset: false });
export const behaviorCoverageReceiptSchema = z
  .object({
    contract: z.literal("behavior-source-coverage-v1"),
    provider: z.enum(["linux_audit_behavior_v1", "windows_native_behavior_v1"]),
    category: z.enum(["logon_events", "file_events", "device_events"]),
    localActor: z.string().min(1).max(200),
    scopeHash: hash,
    generation: z.string().min(1).max(100),
    sequence: z.number().int().nonnegative(),
    previousHash: hash.nullable(),
    startUtc: instant,
    endUtc: instant,
    monotonicDurationMs: z.number().finite().int().nonnegative(),
    state: z.enum(["complete", "partial", "unsupported"]),
    nativeLost: z.number().int().nonnegative().nullable(),
    dropped: z.number().int().nonnegative(),
    unresolvedActors: z.number().int().nonnegative(),
    clockDiscontinuities: z.number().int().nonnegative(),
    evidenceIds: z.array(z.string().min(1).max(200)).max(128),
  })
  .strict();
export type BehaviorCoverageReceipt = z.infer<typeof behaviorCoverageReceiptSchema>;
export type StoredCoverageReceipt = BehaviorCoverageReceipt & { eventId: string; receiptHash: string };
export function validateBehaviorCoverage(
  value: unknown,
  os: string,
  observedAt: string,
): StoredCoverageReceipt["receiptHash"] {
  const v = behaviorCoverageReceiptSchema.parse(value);
  if (
    (os === "linux" ? "linux_audit_behavior_v1" : os === "windows" ? "windows_native_behavior_v1" : "") !== v.provider
  )
    throw new Error("BEHAVIOR_COVERAGE_PROVIDER_SCOPE_MISMATCH");
  const duration = Date.parse(v.endUtc) - Date.parse(v.startUtc);
  if (duration <= 0 || Date.parse(v.endUtc) > Date.parse(observedAt)) throw new Error("BEHAVIOR_COVERAGE_TIME_INVALID");
  if (v.sequence === 0 ? v.previousHash !== null : v.previousHash === null)
    throw new Error("BEHAVIOR_COVERAGE_CHAIN_INVALID");
  // One-second precision accommodates audit/status clocks; larger discontinuities cannot establish continuity.
  if (
    v.state === "complete" &&
    (v.nativeLost === null ||
      v.nativeLost !== 0 ||
      v.dropped !== 0 ||
      v.unresolvedActors !== 0 ||
      v.clockDiscontinuities !== 0 ||
      Math.abs(duration - v.monotonicDurationMs) > 1000)
  )
    throw new Error("BEHAVIOR_COMPLETE_COVERAGE_NOT_ESTABLISHED");
  return createHash("sha256").update(JSON.stringify(v)).digest("hex");
}
/** Collapse only one uninterrupted, internally consistent source stream; partial/gap reports never become zeros. */
export function coverageForDay(
  scope: BehaviorScope,
  userId: string,
  deviceId: string,
  date: string,
  receipts: readonly StoredCoverageReceipt[],
): DayCoverage[] {
  const start = Date.parse(date + "T00:00:00Z"),
    end = start + 86400000;
  if (!Number.isFinite(start) || new Date(start).toISOString().slice(0, 10) !== date)
    throw new Error("BEHAVIOR_INVALID_DATE");
  const groups = new Map<string, StoredCoverageReceipt[]>();
  for (const r of receipts) {
    const { eventId: _eventId, receiptHash, ...receipt } = r;
    if (
      validateBehaviorCoverage(receipt, r.provider === "linux_audit_behavior_v1" ? "linux" : "windows", r.endUtc) !==
      receiptHash
    )
      throw new Error("BEHAVIOR_COVERAGE_HASH_MISMATCH");
    if (Date.parse(r.endUtc) <= start || Date.parse(r.startUtc) >= end) continue;
    const key = JSON.stringify([r.provider, r.category, r.localActor, r.scopeHash, r.generation]);
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const result: DayCoverage[] = [];
  for (const rows of groups.values()) {
    rows.sort((a, b) => a.sequence - b.sequence);
    const seen = new Map<number, StoredCoverageReceipt>();
    let valid = true;
    for (const r of rows) {
      const old = seen.get(r.sequence);
      if (old && old.receiptHash !== r.receiptHash) valid = false;
      else seen.set(r.sequence, r);
    }
    const unique = [...seen.values()];
    let cursor = start,
      previous: StoredCoverageReceipt | undefined;
    const evidence = new Set<string>();
    for (const r of unique) {
      const a = Date.parse(r.startUtc),
        b = Date.parse(r.endUtc);
      if (
        r.state !== "complete" ||
        a > cursor ||
        (previous &&
          (r.sequence !== previous.sequence + 1 ||
            r.previousHash !== previous.receiptHash ||
            a !== Date.parse(previous.endUtc)))
      )
        valid = false;
      cursor = Math.max(cursor, b);
      previous = r;
      evidence.add(r.eventId);
      r.evidenceIds.forEach((id) => evidence.add(id));
    }
    const first = unique[0];
    if (!first) continue;
    result.push({
      ...scope,
      userId,
      deviceId,
      category: first.category,
      state:
        valid && Date.parse(first.startUtc) <= start && cursor >= end
          ? "complete"
          : unique.every((r) => r.state === "unsupported")
            ? "unsupported"
            : "partial",
      startUtc: new Date(
        Math.max(
          start,
          unique.reduce((a, r) => Math.min(a, Date.parse(r.startUtc)), Infinity),
        ),
      ).toISOString(),
      endUtc: new Date(
        Math.min(
          end,
          unique.reduce((a, r) => Math.max(a, Date.parse(r.endUtc)), -Infinity),
        ),
      ).toISOString(),
      evidenceIds: [...evidence],
      provider: first.provider,
      scopeHash: first.scopeHash,
    });
  }
  // Conflicting generations/scopes must not allow one apparently complete stream to hide a restart or gap.
  for (const category of ["logon_events", "file_events", "device_events"] as const) {
    const streams = result.filter((r) => r.category === category);
    if (streams.length > 1) for (const stream of streams) stream.state = "partial";
  }
  return result;
}
