import { createHash } from "node:crypto";

import { RepositoryError } from "@/repositories/repository-error";
import type { ResponseActionState, ResponseActionType } from "@/types/insider-risk";

export const highImpactActions = new Set<ResponseActionType>([
  "revoke_user_sessions",
  "isolate_device",
  "terminate_process",
  "block_domain",
  "restrict_usb",
  "disable_account",
  "quarantine_file",
]);

const transitions: Record<ResponseActionState, readonly ResponseActionState[]> = {
  draft: ["requested"],
  requested: ["pending_approval", "approved", "rejected"],
  pending_approval: ["approved", "rejected"],
  approved: ["sent", "rolled_back"],
  rejected: [],
  sent: ["acknowledged", "failed"],
  acknowledged: ["executed", "failed"],
  executed: ["verification_pending", "failed"],
  failed: ["rolled_back"],
  verification_pending: ["verified", "failed"],
  verified: ["rolled_back"],
  rolled_back: [],
};

export function stableResponseId(prefix: string, ...parts: string[]) {
  return `${prefix}_${createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 22)}`;
}

export function assertResponseTransition(current: ResponseActionState, next: ResponseActionState) {
  if (!transitions[current].includes(next)) {
    throw new RepositoryError(
      "VALIDATION_ERROR",
      `Invalid response action transition: ${current} → ${next}.`,
      { current, allowed: transitions[current] },
    );
  }
}
