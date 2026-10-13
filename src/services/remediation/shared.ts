import "server-only";

import { createHash, randomUUID } from "node:crypto";
import type { Sql } from "postgres";

import { toJsonValue } from "@/lib/json-value";

import type { PatchCatalogItem, PatchSeverity, RemediationRingId } from "@/types/remediation";
import type { EntityScope } from "@/types/tenancy";

export function remediationId(prefix: string) {
  return `${prefix}_${randomUUID().replaceAll("-", "")}`;
}

export async function recordRemediationActivity(
  tx: Sql,
  scope: EntityScope,
  input: {
    resourceType: "patch" | "campaign" | "target" | "wave" | "exception" | "privilege_policy" | "privilege_request";
    resourceId: string;
    eventType: string;
    actorId: string;
    what: string;
    why: string;
    evidence?: Record<string, unknown>;
    occurredAt?: string;
  },
) {
  await tx`
    insert into remediation_activity (
      id, tenant_id, organization_id, environment_id, resource_type, resource_id,
      event_type, actor_id, what, why, evidence, occurred_at
    ) values (
      ${remediationId("remact")}, ${scope.tenantId}, ${scope.organizationId}, ${scope.environmentId},
      ${input.resourceType}, ${input.resourceId}, ${input.eventType}, ${input.actorId},
      ${input.what}, ${input.why}, ${tx.json(toJsonValue(input.evidence ?? {}))}, ${input.occurredAt ?? new Date().toISOString()}
    )
  `;
}

export function severityRisk(severity: PatchSeverity, knownExploited: boolean) {
  const baseline: Record<PatchSeverity, number> = {
    critical: 92,
    high: 78,
    medium: 58,
    low: 30,
    unknown: 20,
  };
  return Math.min(100, baseline[severity] + (knownExploited ? 8 : 0));
}

export function versionIsAffected(patch: PatchCatalogItem, currentVersion?: string) {
  if (!currentVersion || currentVersion === patch.targetVersion) return false;
  return patch.affectedVersions.includes(currentVersion);
}

export function stableCohortScore(campaignId: string, agentId: string) {
  const digest = createHash("sha256").update(`${campaignId}|${agentId}`).digest();
  return digest.readUInt32BE(0) / 0xffffffff;
}

export function assignRemediationRing(
  campaignId: string,
  agentId: string,
  criticality: "tier0" | "tier1" | "tier2" | "tier3" | "unclassified",
): RemediationRingId {
  // Critical assets never become the first experiment by default.
  if (criticality === "tier0" || criticality === "tier1") return "production";
  const score = stableCohortScore(campaignId, agentId) * 100;
  if (score < 1) return "canary";
  if (score < 10) return "pilot";
  if (score < 50) return "broad";
  return "production";
}

export const ringOrder: RemediationRingId[] = ["canary", "pilot", "broad", "production"];
