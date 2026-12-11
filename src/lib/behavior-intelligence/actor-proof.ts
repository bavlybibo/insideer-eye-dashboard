import type { BehaviorScope } from "./features.ts";
import type { BehaviorSourceEvent } from "./telemetry.ts";
/** An administrator confirms the directory relationship; the endpoint must first prove the local actor exists. */
export function assertBehaviorActorProof(
  scope: BehaviorScope,
  deviceId: string,
  localActor: string,
  event: BehaviorSourceEvent | undefined,
  platform: string,
) {
  if (
    !event ||
    event.tenantId !== scope.tenantId ||
    event.organizationId !== scope.organizationId ||
    event.environmentId !== scope.environmentId ||
    event.deviceId !== deviceId ||
    event.userId !== localActor ||
    !["provider_observed", "partial"].includes(event.truthState) ||
    event.simulatedScenarioId ||
    (platform === "windows" &&
      (event.eventType !== "file_write_access" ||
        event.metadata.auditEventId !== 4663 ||
        !/^windows-sid-sha256:[a-f0-9]{64}$/.test(event.userId ?? ""))) ||
    ["system", "service"].includes(String(event.metadata.actorKind)) ||
    !(
      platform === "linux" ? ["kernel_audit_loginuid"] : platform === "windows" ? ["native_audit_subject_sid"] : []
    ).includes(String(event.metadata.actorAttribution))
  )
    throw new Error("BEHAVIOR_ACTOR_SOURCE_PROOF_REQUIRED");
}
