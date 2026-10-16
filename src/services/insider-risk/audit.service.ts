import { createHash } from "node:crypto";

import { getInsiderRiskRepository } from "@/repositories/insider-risk.repository.factory";
import type { EntityScope } from "@/types/tenancy";
import type { SecurityAuditEvent } from "@/types/insider-risk";

function stableAuditId(type: string, correlationId: string, occurredAt: string, idempotencyKey?: string) {
  return `audit_${createHash("sha256")
    .update(idempotencyKey ? `idempotent|${idempotencyKey}` : `${type}|${correlationId}|${occurredAt}`)
    .digest("hex")
    .slice(0, 24)}`;
}

export async function recordSecurityAuditEvent(input: EntityScope & {
  type: string;
  actorId?: string;
  actorType: SecurityAuditEvent["actorType"];
  targetId?: string;
  correlationId: string;
  outcome: SecurityAuditEvent["outcome"];
  details?: SecurityAuditEvent["details"];
  idempotencyKey?: string;
}) {
  const occurredAt = new Date().toISOString();
  const { idempotencyKey, ...eventInput } = input;
  const event: SecurityAuditEvent = {
    ...eventInput,
    id: stableAuditId(input.type, input.correlationId, occurredAt, idempotencyKey),
    occurredAt,
    details: input.details ?? {},
  };
  return getInsiderRiskRepository().createAuditEvent(event);
}
