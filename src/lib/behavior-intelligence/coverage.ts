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
  return coverageForInterval(
    scope,
    userId,
    deviceId,
    new Date(start).toISOString(),
    new Date(end).toISOString(),
    receipts,
  );
}
/** The same receipt-chain rules, restricted to the requested half-open interval. */
export function coverageForInterval(
  scope: BehaviorScope,
  userId: string,
  deviceId: string,
  startUtc: string,
  endUtc: string,
  receipts: readonly StoredCoverageReceipt[],
): DayCoverage[] {
  const start = Date.parse(startUtc),
    end = Date.parse(endUtc);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start)
    throw new Error("BEHAVIOR_COVERAGE_TIME_INVALID");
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

const counter = z.number().int().nonnegative().nullable();
export const linuxCoverageProofSchema = z
  .object({
    contract: z.literal("linux-native-source-proof-v1"),
    sourceBatchSha256: hash,
    generation: z.string().min(1).max(100),
    scopeHash: hash,
    auditDeliveryProven: z.boolean(),
    dispatcherKnown: z.boolean(),
    dispatcherLost: counter,
    dispatcherDropped: counter,
    auditKernelLost: counter,
    barrierStart: z.string().max(200).nullable(),
    barrierEnd: z.string().max(200).nullable(),
    fileKnown: z.boolean(),
    fileLost: counter,
    fileDropped: counter,
    fileUnsupported: counter,
    usbKnown: z.boolean(),
    usbLost: counter,
    usbUnresolved: counter,
  })
  .strict();
/** Complete temporal coverage requires retained OS-source evidence, not just a boolean supplied by an endpoint. */
export function assertNativeCoverageProof(receipt: BehaviorCoverageReceipt, value: unknown) {
  if (receipt.state !== "complete") return;
  if (receipt.provider !== "linux_audit_behavior_v1") throw new Error("BEHAVIOR_NATIVE_SOURCE_PROOF_UNSUPPORTED");
  const parsed = linuxCoverageProofSchema.safeParse(value);
  if (!parsed.success) throw new Error("BEHAVIOR_NATIVE_SOURCE_PROOF_REQUIRED");
  const p = parsed.data;
  if (p.generation !== receipt.generation || p.scopeHash !== receipt.scopeHash)
    throw new Error("BEHAVIOR_COVERAGE_SOURCE_PROOF_MISMATCH");
  if (receipt.category === "device_events") {
    if (!p.usbKnown || p.usbLost !== 0 || p.usbUnresolved !== 0)
      throw new Error("BEHAVIOR_DEVICE_COVERAGE_NOT_ESTABLISHED");
    return;
  }
  if (
    !p.auditDeliveryProven ||
    !p.dispatcherKnown ||
    p.dispatcherLost !== 0 ||
    p.dispatcherDropped !== 0 ||
    p.auditKernelLost !== 0 ||
    !/^audit:[a-f0-9-]{36}:[0-9]+\.[0-9]+:[0-9]+$/.test(p.barrierStart ?? "") ||
    !/^audit:[a-f0-9-]{36}:[0-9]+\.[0-9]+:[0-9]+$/.test(p.barrierEnd ?? "")
  )
    throw new Error("BEHAVIOR_AUDIT_DELIVERY_NOT_ESTABLISHED");
  const marker = (id: string | null) => /^audit:([a-f0-9-]{36}):([0-9]+\.[0-9]+):([0-9]+)$/.exec(id ?? "");
  const a = marker(p.barrierStart)!,
    b = marker(p.barrierEnd)!;
  if (
    a[1] !== b[1] ||
    a[1] !== p.generation.split(":")[0] ||
    BigInt(a[3]) >= BigInt(b[3]) ||
    Math.abs(Number(a[2]) * 1000 - Date.parse(receipt.startUtc)) > 1000 ||
    Math.abs(Number(b[2]) * 1000 - Date.parse(receipt.endUtc)) > 1000
  )
    throw new Error("BEHAVIOR_COVERAGE_MARKER_BOUNDARY_MISMATCH");
  if (
    receipt.category === "file_events" &&
    (!p.fileKnown || p.fileLost !== 0 || p.fileDropped !== 0 || p.fileUnsupported !== 0)
  )
    throw new Error("BEHAVIOR_FILE_COVERAGE_NOT_ESTABLISHED");
}
