import "server-only";
import { createHash } from "node:crypto";
import { getPostgresClient } from "@/repositories/postgres-insider-risk/client";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import { assertBehaviorActorProof } from "@/lib/behavior-intelligence/actor-proof";
import {
  assertNativeCoverageProof,
  linuxCoverageProofSchema,
  behaviorCoverageReceiptSchema,
  validateBehaviorCoverage,
} from "@/lib/behavior-intelligence/coverage";
import type { BehaviorScope } from "@/lib/behavior-intelligence/features";
import type { BehaviorSourceEvent } from "@/lib/behavior-intelligence/telemetry";
type CoverageEvent = BehaviorSourceEvent & { ingestedAt?: string };
/** Source is always the stored authenticated telemetry record, including on a duplicate delivery. */
export async function persistBehaviorCoverage(event: CoverageEvent, platform: string) {
  if (event.eventType !== "behavior_coverage_report") return;
  const receipt = behaviorCoverageReceiptSchema.parse(event.metadata.behaviorCoverage);
  const receiptHash = validateBehaviorCoverage(receipt, platform, event.ingestedAt ?? new Date().toISOString());
  assertNativeCoverageProof(receipt, event.metadata.nativeCoverageProof);
  const sourceProof = linuxCoverageProofSchema.safeParse(event.metadata.nativeCoverageProof);
  if (
    event.userId !== receipt.localActor ||
    !event.deviceId ||
    event.simulatedScenarioId ||
    !["provider_observed", "partial"].includes(event.truthState)
  )
    throw new Error("BEHAVIOR_COVERAGE_ACTOR_MISMATCH");
  await withRlsScope(getPostgresClient(), event, async (tx) => {
    const bindings = await tx`select user_id from behavior_actor_bindings where tenant_id=${event.tenantId}
      and organization_id=${event.organizationId} and environment_id=${event.environmentId}
      and device_id=${event.deviceId!} and local_actor=${receipt.localActor} and source_proof_event_id is not null`;
    if (bindings.length !== 1) return; // Raw source receipt remains retained until its actor is verified.
    const userId = String(bindings[0].user_id);
    const record = {
      tenantId: event.tenantId,
      organizationId: event.organizationId,
      environmentId: event.environmentId,
      userId,
      deviceId: event.deviceId,
      category: receipt.category,
      state: receipt.state,
      startUtc: receipt.startUtc,
      endUtc: receipt.endUtc,
      evidenceIds: [event.eventId, ...receipt.evidenceIds],
      sourceEventId: event.eventId,
      receiptHash,
      sourceProof: sourceProof.success ? sourceProof.data : null,
      receipt,
    };
    const id = "coverage_" + createHash("sha256").update(event.eventId).digest("hex");
    await tx`insert into behavior_coverage_evidence(tenant_id,organization_id,environment_id,id,user_id,device_id,category,state,start_utc,end_utc,record)
      values(${event.tenantId},${event.organizationId},${event.environmentId},${id},${userId},${event.deviceId!},${receipt.category},${receipt.state},
        ${receipt.startUtc},${receipt.endUtc},${tx.json(record)}) on conflict do nothing`;
  });
}
export async function bindBehaviorActor(
  scope: BehaviorScope,
  deviceId: string,
  localActor: string,
  userId: string,
  reviewerId: string,
  proofEventId: string,
  platform: string,
) {
  const retained = await withRlsScope(getPostgresClient(), scope, async (tx) => {
    const proof = await tx<
      { record: BehaviorSourceEvent }[]
    >`select record from telemetry_events where tenant_id=${scope.tenantId}
      and organization_id=${scope.organizationId} and environment_id=${scope.environmentId} and id=${proofEventId}`;
    assertBehaviorActorProof(scope, deviceId, localActor, proof[0]?.record, platform);
    const users =
      await tx`select id from iam_users where tenant_id=${scope.tenantId} and organization_id=${scope.organizationId}
      and environment_id=${scope.environmentId} and id=${userId} and active`;
    if (users.length !== 1) throw new Error("BEHAVIOR_DIRECTORY_IDENTITY_NOT_FOUND");
    const existing =
      await tx`select user_id,source_proof_event_id from behavior_actor_bindings where tenant_id=${scope.tenantId}
      and organization_id=${scope.organizationId} and environment_id=${scope.environmentId} and device_id=${deviceId} and local_actor=${localActor}`;
    if (existing.length && (existing[0].user_id !== userId || existing[0].source_proof_event_id !== proofEventId))
      throw new Error("BEHAVIOR_ACTOR_ALREADY_BOUND");
    await tx`insert into behavior_actor_bindings(tenant_id,organization_id,environment_id,device_id,local_actor,user_id,verified_by,source_proof_event_id)
      values(${scope.tenantId},${scope.organizationId},${scope.environmentId},${deviceId},${localActor},${userId},${reviewerId},${proofEventId}) on conflict do nothing`;
    // Bounded catch-up for source receipts arriving before an administrator verified this actor.
    return tx<{ record: CoverageEvent }[]>`select record from telemetry_events where tenant_id=${scope.tenantId}
      and organization_id=${scope.organizationId} and environment_id=${scope.environmentId} and record->>'deviceId'=${deviceId}
      and record->>'userId'=${localActor} and record->>'eventType'='behavior_coverage_report'
      and occurred_at >= clock_timestamp()-interval '32 days' order by occurred_at desc limit 100001`;
  });
  if (retained.length > 100000) throw new Error("BEHAVIOR_COVERAGE_BACKFILL_BUDGET_EXCEEDED");
  for (const row of retained) await persistBehaviorCoverage(row.record, platform);
  return { deviceId, userId, proofEventId };
}
