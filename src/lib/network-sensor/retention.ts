import { z } from "zod";
import { networkFailure } from "@/lib/network-sensor/errors";
import type { NetworkRecord, NetworkRecordClass, NetworkRetentionPolicies, NetworkRetentionPolicy } from "@/types/network-sensor";

export const networkRetentionSchema = z.strictObject({
  enabled: z.literal(true), retainForSeconds: z.number().int().min(60).max(31_536_000),
  maximumRows: z.number().int().min(1).max(10_000_000), maximumBytes: z.number().int().min(1).max(1_099_511_627_776),
  expiryJobVersion: z.literal("1"), legalHold: z.enum(["disabled", "authorized_quota_accounted"]),
});
export function networkRecordClasses(record: NetworkRecord): NetworkRecordClass[] {
  const specific: Record<NetworkRecord["recordType"], NetworkRecordClass> = { flow: "flow_summary", dns: "dns_metadata", tls: "tls_metadata", asset: "passive_asset", detection: "detection", sensor_health: "sensor_health", correlation: "correlation" };
  return record.recordType === "sensor_health" ? ["sensor_health"] : ["normalized_observation", specific[record.recordType]];
}
export function requireNetworkRetention(policies: NetworkRetentionPolicies, record: NetworkRecord, now: Date) {
  const required = networkRecordClasses(record);
  const applicable: NetworkRetentionPolicy[] = required.map((recordClass) => {
    const parsed = networkRetentionSchema.safeParse(policies[recordClass]);
    if (!parsed.success) return networkFailure("PROVIDER_UNAVAILABLE", 503, `Ingestion disabled: bounded ${recordClass} retention is required.`);
    return parsed.data;
  });
  const seconds = Math.min(...applicable.map((policy) => policy.retainForSeconds));
  return { expiresAt: new Date(now.getTime() + seconds * 1000).toISOString(), required,
    budgets: required.map((recordClass, index) => ({ recordClass, ...applicable[index] })) };
}
