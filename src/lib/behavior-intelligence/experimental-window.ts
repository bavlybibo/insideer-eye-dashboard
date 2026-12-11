import { createHash } from "node:crypto";
import { z } from "zod";
import {
  assertNativeCoverageProof,
  coverageForInterval,
  linuxCoverageProofSchema,
  validateBehaviorCoverage,
  type BehaviorCoverageReceipt,
} from "./coverage.ts";
import { behaviorCategories, behaviorModel, type BehaviorScope } from "./features.ts";
import { normalizeBehaviorEvent, type ActorBinding, type BehaviorSourceEvent, type DayCoverage } from "./telemetry.ts";

export const experimentalWindowSchema = z
  .object({
    deviceId: z
      .string()
      .min(1)
      .max(200)
      .regex(/^[^\u0000-\u001f\u007f]+$/),
    startUtc: z.string().datetime({ offset: false }),
    endUtc: z.string().datetime({ offset: false }),
  })
  .strict();
export type ExperimentalWindow = z.infer<typeof experimentalWindowSchema>;
export type ExperimentalCoverageEvidence = {
  record: DayCoverage & {
    receipt: BehaviorCoverageReceipt;
    sourceEventId: string;
    receiptHash: string;
    sourceProof: unknown;
  };
  source: BehaviorSourceEvent | null;
};
function sameScope(a: BehaviorScope, b: BehaviorScope) {
  return a.tenantId === b.tenantId && a.organizationId === b.organizationId && a.environmentId === b.environmentId;
}
function hash(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}
export function validateExperimentalWindow(value: unknown, now: string): ExperimentalWindow {
  const parsed = experimentalWindowSchema.safeParse(value);
  if (!parsed.success) throw new Error("BEHAVIOR_EXPERIMENT_INVALID_WINDOW");
  const start = Date.parse(parsed.data.startUtc),
    end = Date.parse(parsed.data.endUtc),
    clock = Date.parse(now);
  if (
    !Number.isFinite(clock) ||
    end - start < 10000 ||
    end - start > 4 * 3600000 ||
    parsed.data.startUtc.slice(0, 10) !== parsed.data.endUtc.slice(0, 10) ||
    end > clock + 4 * 3600000
  )
    throw new Error("BEHAVIOR_EXPERIMENT_INVALID_WINDOW");
  return {
    deviceId: parsed.data.deviceId,
    startUtc: new Date(start).toISOString(),
    endUtc: new Date(end).toISOString(),
  };
}
export function experimentalWindowIdentity(
  scope: BehaviorScope,
  userId: string,
  value: ExperimentalWindow,
  now: string,
) {
  const window = validateExperimentalWindow(value, now);
  const inputSha256 = hash([
    scope.tenantId,
    scope.organizationId,
    scope.environmentId,
    userId,
    window.deviceId,
    window.startUtc,
    window.endUtc,
    behaviorModel.modelSha256,
    "experimental_native_window",
  ]);
  return {
    id: "behavior_" + inputSha256,
    inputSha256,
    window,
    date: window.startUtc.slice(0, 10),
    availableAt:
      Date.parse(window.endUtc) > Date.parse(now) ? new Date(Date.parse(window.endUtc) + 90000).toISOString() : now,
  };
}

/** No daily row is constructed or stored. Zeros for historical statistics are the frozen model's real cold-start rule. */
export function prepareExperimentalWindow(
  scope: BehaviorScope,
  userId: string,
  value: ExperimentalWindow,
  now: string,
  platform: string,
  sources: {
    bindings: readonly ActorBinding[];
    events: readonly BehaviorSourceEvent[];
    coverage: readonly ExperimentalCoverageEvidence[];
    hasObservedHistory: boolean;
  },
) {
  const window = validateExperimentalWindow(value, now);
  const start = Date.parse(window.startUtc),
    end = Date.parse(window.endUtc);
  if (Date.parse(now) < end) throw new Error("BEHAVIOR_EXPERIMENT_WINDOW_NOT_ENDED");
  if (sources.hasObservedHistory) throw new Error("BEHAVIOR_EXPERIMENT_OBSERVED_HISTORY_UNSUPPORTED");
  const bindings = sources.bindings;
  if (
    bindings.length !== 1 ||
    bindings.some((b) => !b.verified || !sameScope(scope, b) || b.userId !== userId || b.deviceId !== window.deviceId)
  )
    throw new Error("BEHAVIOR_EXPERIMENT_SINGLE_VERIFIED_ACTOR_REQUIRED");
  const actor = bindings[0].localActor;
  const provider =
    platform === "linux" ? "linux_audit_behavior_v1" : platform === "windows" ? "windows_native_behavior_v1" : "";
  const seenReceipts = new Map<string, string>();
  const receipts = sources.coverage.map(({ record: r, source }) => {
    if (
      !sameScope(scope, r) ||
      r.userId !== userId ||
      r.deviceId !== window.deviceId ||
      !r.receipt ||
      r.receipt.localActor !== actor ||
      r.receipt.provider !== provider ||
      r.category !== r.receipt.category ||
      r.state !== r.receipt.state ||
      Date.parse(r.startUtc) !== Date.parse(r.receipt.startUtc) ||
      Date.parse(r.endUtc) !== Date.parse(r.receipt.endUtc) ||
      Date.parse(r.endUtc) <= start ||
      Date.parse(r.startUtc) >= end
    )
      throw new Error("BEHAVIOR_COVERAGE_SCOPE_MISMATCH");
    const receiptHash = validateBehaviorCoverage(r.receipt, platform, now);
    if (receiptHash !== r.receiptHash) throw new Error("BEHAVIOR_COVERAGE_HASH_MISMATCH");
    if (
      !source ||
      !sameScope(scope, source) ||
      source.deviceId !== window.deviceId ||
      source.userId !== actor ||
      source.eventId !== r.sourceEventId ||
      source.eventType !== "behavior_coverage_report" ||
      source.simulatedScenarioId ||
      !["provider_observed", "partial"].includes(source.truthState) ||
      validateBehaviorCoverage(source.metadata.behaviorCoverage, platform, now) !== receiptHash
    )
      throw new Error("BEHAVIOR_EXPERIMENT_COVERAGE_SOURCE_MISMATCH");
    assertNativeCoverageProof(r.receipt, r.sourceProof);
    assertNativeCoverageProof(r.receipt, source.metadata.nativeCoverageProof);
    if (
      r.state === "complete" &&
      hash(linuxCoverageProofSchema.parse(r.sourceProof)) !==
        hash(linuxCoverageProofSchema.parse(source.metadata.nativeCoverageProof))
    )
      throw new Error("BEHAVIOR_COVERAGE_SOURCE_PROOF_MISMATCH");
    const signature = hash([receiptHash, r.sourceProof]);
    if (seenReceipts.has(r.sourceEventId) && seenReceipts.get(r.sourceEventId) !== signature)
      throw new Error("BEHAVIOR_CONFLICTING_RECEIPT_ID");
    seenReceipts.set(r.sourceEventId, signature);
    return { ...r.receipt, eventId: r.sourceEventId, receiptHash };
  });
  const coverage = coverageForInterval(scope, userId, window.deviceId, window.startUtc, window.endUtc, receipts);
  if (
    behaviorCategories.some((category) => {
      const rows = coverage.filter((r) => r.category === category);
      return rows.length !== 1 || rows[0].state !== "complete" || !rows[0].evidenceIds.length;
    })
  )
    throw new Error("BEHAVIOR_EXPERIMENT_COVERAGE_NOT_ESTABLISHED");
  const observedCounts = { logon_events: 0, file_events: 0, device_events: 0 };
  const seen = new Map<string, string>();
  const evidence = new Set(receipts.flatMap((r) => [r.eventId, ...r.evidenceIds]));
  const events: { eventId: string; eventType: string; occurredAt: string; category: string; deviceId: string }[] = [];
  const omissions: Record<string, number> = {};
  for (const event of sources.events) {
    if (!sameScope(scope, event) || event.deviceId !== window.deviceId || event.userId !== actor)
      throw new Error("BEHAVIOR_EVENT_SCOPE_MISMATCH");
    const at = Date.parse(event.occurredAt);
    if (!Number.isFinite(at)) throw new Error("BEHAVIOR_EVENT_TIME_INVALID");
    if (at < start || at >= end) continue;
    const signature = hash([
      event.eventType,
      event.occurredAt,
      event.truthState,
      event.metadata,
      event.behavior,
      event.simulatedScenarioId,
    ]);
    if (seen.has(event.eventId)) {
      if (seen.get(event.eventId) !== signature) throw new Error("BEHAVIOR_CONFLICTING_EVENT_ID");
      continue;
    }
    seen.set(event.eventId, signature);
    const mapped = normalizeBehaviorEvent(scope, event, bindings);
    if (mapped.status !== "mapped") {
      omissions[mapped.reason] = (omissions[mapped.reason] ?? 0) + 1;
      continue;
    }
    const qualified = coverage.find((r) => r.category === mapped.category)!;
    if (
      event.metadata.behaviorProvider !== qualified.provider ||
      event.metadata.behaviorScopeHash !== qualified.scopeHash
    )
      throw new Error("BEHAVIOR_EXPERIMENT_EVENT_SOURCE_SCOPE_MISMATCH");
    if (mapped.quality !== "provider_observed") throw new Error("BEHAVIOR_EXPERIMENT_PARTIAL_EVENT");
    observedCounts[mapped.category]++;
    evidence.add(mapped.eventId);
    events.push({
      eventId: mapped.eventId,
      eventType: event.eventType,
      occurredAt: mapped.occurredAt,
      category: mapped.category,
      deviceId: mapped.deviceId,
    });
  }
  if (!events.length) throw new Error("BEHAVIOR_EXPERIMENT_UNOBSERVED_WINDOW");
  events.sort((a, b) => a.occurredAt.localeCompare(b.occurredAt) || a.eventId.localeCompare(b.eventId));
  // Minute buckets for short windows; hour buckets for longer windows, always <=48.
  const bucketMs = Math.ceil((end - start) / 60000) <= 48 ? 60000 : 3600000;
  const timeline = Array.from({ length: Math.ceil((end - start) / bucketMs) }, (_, i) => ({
    at: new Date(start + i * bucketMs).toISOString(),
    logon_events: 0,
    file_events: 0,
    device_events: 0,
  }));
  for (const event of events)
    timeline[Math.floor((Date.parse(event.occurredAt) - start) / bucketMs)][
      event.category as keyof typeof observedCounts
    ]++;
  const weekday = (new Date(start).getUTCDay() + 6) % 7;
  const vector = Array.from(
    Float32Array.from([
      ...behaviorCategories.flatMap((category) => [observedCounts[category], 0, 0, 0, 1]),
      weekday,
      weekday >= 5 ? 1 : 0,
    ]),
  );
  const bytes = Buffer.alloc(68);
  vector.forEach((n, i) => bytes.writeFloatLE(n, i * 4));
  const evidenceIds = [...evidence].sort();
  const features = {
    status: "ready",
    vector,
    vectorSha256: createHash("sha256").update(bytes).digest("hex"),
    historyRows: 0,
    historyStatus: "insufficient_history",
    historyDates: [],
    historyCoverageGaps: [],
    missing: [],
    experimentalHistorySelection: "zero_prior_actual_observed_daily_inputs",
  };
  return {
    features,
    model: behaviorModel,
    window,
    observedCounts,
    endpointIds: [window.deviceId],
    evidenceIds,
    sourceEventIds: events.map((e) => e.eventId),
    sourceEventCount: events.length,
    inputEvidenceSha256: hash({ window, sourceEvents: events, receipts, vectorSha256: features.vectorSha256 }),
    coverage: Object.fromEntries(coverage.map((r) => [r.category, r.state])),
    coverageReceipts: sources.coverage.map((r) => r.record),
    activity: { timeline, events: events.slice(0, 200) },
    activityEventCount: events.length,
    activityEventsTruncated: events.length > 200,
    omissions,
    productionAlertSuppressed: true,
    limitations: [
      "Experimental bounded native window; counts are actual interval observations without extrapolation and differ from the model's daily decision unit.",
      "History selection requires zero prior actual observed daily inputs. Historical mean, standard deviation and z-score use the frozen model's cold-start zeros; no observations are fabricated.",
      "Development validation only; experimental threshold comparisons cannot produce production alerts or responses.",
    ],
  };
}
