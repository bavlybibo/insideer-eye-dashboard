import "server-only";

import { listRegistrationRequestRecords, updateRegistrationRequestRecord } from "@/repositories/auth/registration-request.repository";
import { recordSecurityAuditEvent } from "@/services/insider-risk/audit.service";
import type {
  RegistrationAccessRequest,
  RegistrationRequestAction,
  RegistrationRequestStatus,
} from "@/types/auth";
import type { EntityScope } from "@/types/tenancy";
import type { SessionUser } from "@/types/user";

export async function listRegistrationRequests(
  scope: EntityScope,
  limit = 40,
): Promise<RegistrationAccessRequest[]> {
  const count = Math.min(100, Math.max(1, limit));
  return listRegistrationRequestRecords(scope, count);
}

function nextStatus(action: RegistrationRequestAction): RegistrationRequestStatus {
  if (action === "mark_reviewed") return "reviewed";
  if (action === "reject") return "rejected";
  if (action === "mark_fulfilled") return "fulfilled";
  return "pending";
}

export async function updateRegistrationRequest(
  actor: SessionUser,
  scope: EntityScope,
  requestId: string,
  action: RegistrationRequestAction,
  notes: string,
  correlationId: string,
) {
  const targetStatus = nextStatus(action);
  const request = await updateRegistrationRequestRecord({ scope, requestId, targetStatus, notes, actorId: actor.id });
  if (!request) return null;

  await recordSecurityAuditEvent({
    ...scope,
    type: `auth.registration.${targetStatus}`,
    actorId: actor.id,
    actorType: "user",
    targetId: request.id,
    correlationId,
    outcome: "success",
    details: { action, status: targetStatus, notesProvided: Boolean(notes), credentialProvisionedByThisAction: false },
  });
  return request;
}
