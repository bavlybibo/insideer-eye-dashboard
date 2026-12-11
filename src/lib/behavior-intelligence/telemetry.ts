import { createHash } from "node:crypto";
import type { DailyBehaviorRow, BehaviorCategory, BehaviorScope } from "./features.ts";
export const behaviorEventMapping: Readonly<Record<string, BehaviorCategory>> = {
  user_login: "logon_events",
  session_logon: "logon_events",
  session_logoff: "logon_events",
  file_created: "file_events",
  file_read: "file_events",
  file_written: "file_events",
  file_modified: "file_events",
  file_copied: "file_events",
  file_moved: "file_events",
  file_deleted: "file_events",
  file_uploaded: "file_events",
  usb_connected: "device_events",
  usb_removed: "device_events",
};
export type BehaviorSourceEvent = BehaviorScope & {
  eventId: string;
  deviceId?: string;
  userId?: string;
  occurredAt: string;
  eventType: string;
  truthState: string;
  metadata: Record<string, unknown>;
  simulatedScenarioId?: string;
  behavior?: { truthClass?: string; operationSemantics?: string };
};
export type ActorBinding = BehaviorScope & { deviceId: string; localActor: string; userId: string; verified: boolean };
export type DayCoverage = BehaviorScope & {
  userId: string;
  deviceId: string;
  category: BehaviorCategory;
  state: "complete" | "partial" | "unsupported" | "missing";
  evidenceIds: string[];
  startUtc: string;
  endUtc: string;
  provider?: string;
  scopeHash?: string;
};
function scoped(a: BehaviorScope, b: BehaviorScope) {
  return a.tenantId === b.tenantId && a.organizationId === b.organizationId && a.environmentId === b.environmentId;
}
export function normalizeBehaviorEvent(
  scope: BehaviorScope,
  event: BehaviorSourceEvent,
  bindings: readonly ActorBinding[],
) {
  if (!scoped(scope, event)) throw new Error("BEHAVIOR_EVENT_SCOPE_MISMATCH");
  if (!["provider_observed", "partial"].includes(event.truthState) || event.simulatedScenarioId)
    return { status: "excluded", reason: "not_genuine_native_observation" } as const;
  // Audit access, provider correlations and device-presence reconciliation do not
  // establish CERT-equivalent user operations. Keep them as investigation evidence.
  if (event.eventType === "file_write_access" || event.behavior?.operationSemantics === "AUDITED_ACCESS_USED")
    return { status: "excluded", reason: "audited_access_is_not_completed_file_operation" } as const;
  if (
    event.behavior?.truthClass === "CORRELATED" ||
    event.behavior?.operationSemantics === "CORRELATED_TRANSFER" ||
    event.metadata.observationMode === "presence_reconciliation"
  )
    return { status: "excluded", reason: "correlation_or_presence_is_not_user_operation" } as const;
  const category = behaviorEventMapping[event.eventType];
  if (!category) return { status: "excluded", reason: "unmapped_event_type" } as const;
  if (!event.deviceId || !event.userId || !event.eventId)
    return { status: "unresolved", reason: "actual_actor_identity_missing" } as const;
  // A system/service principal is not an employee, even if a directory binding was supplied.
  if (["system", "service"].includes(String(event.metadata.actorKind)))
    return { status: "excluded", reason: "non_user_security_principal" } as const;
  const binding = bindings.find(
    (b) => b.verified && scoped(scope, b) && b.deviceId === event.deviceId && b.localActor === event.userId,
  );
  if (!binding) return { status: "unresolved", reason: "directory_binding_missing" } as const;
  if (
    bindings.filter(
      (b) => b.verified && scoped(scope, b) && b.deviceId === event.deviceId && b.localActor === event.userId,
    ).length !== 1
  )
    throw new Error("BEHAVIOR_AMBIGUOUS_ACTOR_BINDING");
  const time = Date.parse(event.occurredAt);
  if (!Number.isFinite(time) || !/(?:Z|[+-]\d{2}:\d{2})$/.test(event.occurredAt))
    throw new Error("BEHAVIOR_EVENT_TIME_INVALID");
  // Session snapshots, current owner names and directory ownership do not prove an action's actor.
  if (
    event.metadata.observationMode === "snapshot" ||
    event.metadata.actorAttribution === "not_observed" ||
    (category === "file_events" &&
      (event.metadata.sourceProcessResolved === false ||
        ["foreground_context_only", "not_resolved"].includes(String(event.metadata.processAttribution))))
  )
    return { status: "excluded", reason: "snapshot_or_actor_not_observed" } as const;
  return {
    status: "mapped",
    quality: event.truthState,
    userId: binding.userId,
    deviceId: event.deviceId,
    category,
    eventId: event.eventId,
    occurredAt: new Date(time).toISOString(),
  } as const;
}
/** Server-side aggregation. Coverage windows must come from retained provider evidence, never browser claims. */
export function aggregateBehaviorDay(
  scope: BehaviorScope,
  userId: string,
  date: string,
  timezone: string,
  now: string,
  events: readonly BehaviorSourceEvent[],
  bindings: readonly ActorBinding[],
  windows: readonly DayCoverage[],
) {
  if (timezone !== "Etc/UTC") throw new Error("BEHAVIOR_TIMEZONE_NOT_QUALIFIED");
  const start = Date.parse(date + "T00:00:00.000Z");
  const end = start + 86400000;
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !Number.isFinite(start) ||
    new Date(start).toISOString().slice(0, 10) !== date
  )
    throw new Error("BEHAVIOR_INVALID_DATE");
  for (const window of windows)
    if (!scoped(scope, window) || window.userId !== userId) throw new Error("BEHAVIOR_COVERAGE_SCOPE_MISMATCH");
  const partialCategories = new Set<BehaviorCategory>();
  const counts = { logon_events: 0, file_events: 0, device_events: 0 };
  const seen = new Map<string, string>();
  const endpoints = new Set<string>();
  const evidence = new Set<string>();
  const omissions: Record<string, number> = {};
  for (const event of events) {
    const mapped = normalizeBehaviorEvent(scope, event, bindings);
    if (mapped.status !== "mapped") {
      omissions[mapped.reason] = (omissions[mapped.reason] ?? 0) + 1;
      continue;
    }
    const at = Date.parse(mapped.occurredAt);
    if (mapped.userId !== userId || at < start || at >= end) continue;
    const qualified = windows.filter(
      (w) => w.deviceId === mapped.deviceId && w.category === mapped.category && w.state === "complete" && w.provider,
    );
    if (
      qualified.length &&
      !qualified.some(
        (w) => w.provider === event.metadata.behaviorProvider && w.scopeHash === event.metadata.behaviorScopeHash,
      )
    ) {
      omissions.outside_qualified_source_scope = (omissions.outside_qualified_source_scope ?? 0) + 1;
      continue;
    }
    const signature = JSON.stringify(mapped);
    if (seen.has(mapped.eventId)) {
      if (seen.get(mapped.eventId) !== signature) throw new Error("BEHAVIOR_CONFLICTING_EVENT_ID");
      continue;
    }
    seen.set(mapped.eventId, signature);
    counts[mapped.category]++;
    if (mapped.quality === "partial") partialCategories.add(mapped.category);
    endpoints.add(mapped.deviceId);
    evidence.add(mapped.eventId);
  }
  const relevant = bindings.filter((b) => b.verified && scoped(scope, b) && b.userId === userId);
  const requiredDevices = [...new Set(relevant.map((b) => b.deviceId))].sort();
  const coverage: DailyBehaviorRow["coverage"] = {
    logon_events: "missing",
    file_events: "missing",
    device_events: "missing",
  };
  const acceptedCounts: DailyBehaviorRow["counts"] = { logon_events: null, file_events: null, device_events: null };
  for (const category of ["logon_events", "file_events", "device_events"] as const) {
    const intersecting = windows.filter(
      (w) =>
        requiredDevices.includes(w.deviceId) &&
        w.category === category &&
        Date.parse(w.startUtc) < end &&
        Date.parse(w.endUtc) > start,
    );
    const matching = requiredDevices.map((deviceId) =>
      windows.filter(
        (w) =>
          w.deviceId === deviceId &&
          w.category === category &&
          Date.parse(w.startUtc) <= start &&
          Date.parse(w.endUtc) >= end &&
          w.evidenceIds.length > 0,
      ),
    );
    const complete =
      !partialCategories.has(category) &&
      matching.length > 0 &&
      matching.every((ws) => ws.length === 1 && ws[0].state === "complete");
    coverage[category] = complete
      ? "complete"
      : partialCategories.has(category) || intersecting.some((w) => w.state === "partial")
        ? "partial"
        : intersecting.some((w) => w.state === "unsupported")
          ? "unsupported"
          : "missing";
    if (complete) acceptedCounts[category] = counts[category];
    for (const w of intersecting) for (const id of w.evidenceIds) evidence.add(id);
  }
  const row: DailyBehaviorRow = {
    ...scope,
    userId,
    date,
    timezone,
    observed: seen.size > 0,
    closed: Date.parse(now) >= end,
    counts: acceptedCounts,
    coverage,
    endpointIds: [...new Set([...endpoints, ...requiredDevices])].sort(),
    evidenceIds: [...evidence].sort(),
  };
  const inputSha256 = createHash("sha256")
    .update(JSON.stringify({ row, observedCounts: counts }))
    .digest("hex");
  return {
    row,
    observedCounts: counts,
    omissions,
    inputSha256,
    limitations: [
      "Training observed-day union included email and HTTP; this adapter's endpoint-only union differs.",
      "Native event semantics and actor attribution require provider-specific qualification; incomplete coverage is never zero.",
    ],
  };
}
