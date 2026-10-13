import { createHash } from "node:crypto";

import { getHuntingSchema } from "@/services/agent-hunting.service";
import type {
  DetectionRule,
  DetectionRuleBacktest,
  DetectionRuleConfig,
  DetectionRuleException,
  DetectionRuleHealth,
} from "@/types/detection-engineering";

export type DetectionHuntRow = Record<string, string | number | boolean | null>;

const timestampFields = ["Timestamp", "ObservedAt", "AssessedAt", "FirstObservedAt", "LastObservedAt"];
const evidenceAnchorFields = ["EventId", "SnapshotId", "CveId", "CommandId", "CausalityId"];

export function availableFields(config: DetectionRuleConfig) {
  const table = getHuntingSchema().tables.find((item) => item.name === config.query.table);
  if (!table) throw new Error("Unsupported hunting table for detection rule.");
  return table.fields.map((field) => field.name);
}

export function projectedFields(config: DetectionRuleConfig) {
  const available = availableFields(config);
  return config.query.project.length ? config.query.project : available;
}

export function validateDetectionRuleConfig(config: DetectionRuleConfig) {
  const available = availableFields(config);
  const projected = projectedFields(config);
  const required = new Set([
    ...config.entityFields,
    ...config.deduplicationFields,
    ...config.evidenceFields,
  ]);
  const unknown = [...required].filter((field) => !available.includes(field));
  if (unknown.length) throw new Error(`Detection rule references unavailable fields: ${unknown.join(", ")}.`);
  const hidden = [...required].filter((field) => !projected.includes(field));
  if (hidden.length) throw new Error(`Detection rule must project fields used for entities, evidence or deduplication: ${hidden.join(", ")}.`);
  if (!projected.some((field) => timestampFields.includes(field))) {
    throw new Error("Detection rules must project a timestamp field so generated alerts preserve observed time.");
  }
  if (!projected.some((field) => evidenceAnchorFields.includes(field))) {
    throw new Error("Detection rules must project an evidence anchor such as EventId, SnapshotId, CveId, CommandId or CausalityId.");
  }
  if (config.lookbackHours * 60 < config.scheduleMinutes) {
    throw new Error("Detection lookback must cover at least one execution interval.");
  }
  if (config.query.timeRangeHours !== config.lookbackHours) {
    throw new Error("Detection query time range must match the configured lookback window.");
  }
  return { available, projected };
}

function scalarEquals(left: unknown, right: unknown) {
  return String(left ?? "").toLowerCase() === String(right ?? "").toLowerCase();
}

export function matchesException(row: DetectionHuntRow, exception: DetectionRuleException, now = Date.now()) {
  if (exception.expiresAt && new Date(exception.expiresAt).getTime() <= now) return false;
  const actual = row[exception.field];
  if (exception.operator === "eq") return scalarEquals(actual, exception.value);
  if (exception.operator === "neq") return !scalarEquals(actual, exception.value);
  if (exception.operator === "contains") return String(actual ?? "").toLowerCase().includes(String(exception.value).toLowerCase());
  if (exception.operator === "in") {
    return Array.isArray(exception.value) && exception.value.some((value) => scalarEquals(actual, value));
  }
  return false;
}

function fallbackDedupFields(rule: Pick<DetectionRule, "deduplicationFields" | "entityFields" | "evidenceFields">, rows: DetectionHuntRow[]) {
  if (rule.deduplicationFields.length) return rule.deduplicationFields;
  if (rule.entityFields.length) return rule.entityFields;
  const sample = rows[0] ?? {};
  if ("DeviceId" in sample) return ["DeviceId"];
  if ("UserId" in sample) return ["UserId"];
  if ("EventId" in sample) return ["EventId"];
  return rule.evidenceFields.slice(0, 2);
}

function groupingKey(row: DetectionHuntRow, fields: string[]) {
  return fields.length
    ? fields.map((field) => `${field}=${String(row[field] ?? "")}`).join("|")
    : "global";
}

export type DetectionMatchGroup = {
  key: string;
  count: number;
  rows: DetectionHuntRow[];
  deviceId?: string;
  userId?: string;
  evidenceEventIds: string[];
};

export function evaluateDetectionRows(rule: Pick<DetectionRule,
  "deduplicationFields" | "entityFields" | "evidenceFields" | "exceptions" | "thresholdCount" | "maxAlertsPerRun"
>, rows: DetectionHuntRow[]) {
  const now = Date.now();
  const eligible = rows.filter((row) => !rule.exceptions.some((exception) => matchesException(row, exception, now)));
  const dedupFields = fallbackDedupFields(rule, eligible);
  const grouped = new Map<string, DetectionHuntRow[]>();
  for (const row of eligible) {
    const key = groupingKey(row, dedupFields);
    grouped.set(key, [...(grouped.get(key) ?? []), row]);
  }
  const groups: DetectionMatchGroup[] = [...grouped.entries()]
    .filter(([, values]) => values.length >= rule.thresholdCount)
    .map(([key, values]) => ({
      key,
      count: values.length,
      rows: values,
      deviceId: values.map((row) => String(row.DeviceId ?? "")).find(Boolean),
      userId: values.map((row) => String(row.UserId ?? "")).find(Boolean),
      evidenceEventIds: values.map((row) => String(row.EventId ?? "")).filter(Boolean).slice(0, 50),
    }))
    .sort((left, right) => right.count - left.count || left.key.localeCompare(right.key));
  const matchedRows = groups.flatMap((group) => group.rows);
  return {
    rawRowCount: rows.length,
    eligibleRowCount: eligible.length,
    excludedRowCount: rows.length - eligible.length,
    groups,
    matchCount: groups.length,
    excessive: groups.length > rule.maxAlertsPerRun,
    distinctDevices: new Set(matchedRows.map((row) => String(row.DeviceId ?? "")).filter(Boolean)).size,
    distinctUsers: new Set(matchedRows.map((row) => String(row.UserId ?? "")).filter(Boolean)).size,
  };
}

export function backtestHealth(result: Pick<DetectionRuleBacktest, "rawRowCount" | "matchCount" | "volumeState">): DetectionRuleHealth {
  if (result.volumeState === "excessive") return "excessive_volume";
  if (result.rawRowCount === 0) return "no_data";
  if (result.matchCount === 0) return "never_triggered";
  return "healthy";
}

export function emissionFingerprint(ruleId: string, groupKey: string) {
  return createHash("sha256").update(`${ruleId}|${groupKey}`).digest("hex");
}

export function suppressionFingerprint(ruleId: string, ruleVersion: number, groupKey: string) {
  return createHash("sha256").update(`${ruleId}|v${ruleVersion}|${groupKey}`).digest("hex");
}

export function detectionObservedAt(row: DetectionHuntRow, fallback: string) {
  for (const field of timestampFields) {
    const value = row[field];
    if (typeof value === "string" && Number.isFinite(new Date(value).getTime())) return value;
  }
  return fallback;
}

export function pickEvidence(row: DetectionHuntRow, fields: string[]) {
  return Object.fromEntries(fields.map((field) => [field, row[field] ?? null]));
}
