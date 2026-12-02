import "server-only";

import { getAgentControlPlaneRepository } from "@/repositories/agent-control-plane.repository.factory";
import { getInsiderRiskRepository } from "@/repositories/insider-risk.repository.factory";
import { createAgentControlPlaneId } from "@/services/agent-control-plane/shared";
import type { SecurityAuditEvent } from "@/types/insider-risk";
import type { EntityScope } from "@/types/tenancy";

export function buildAgentControlPlaneAuditEvent(
  input: EntityScope & {
    type: string;
    actorId?: string;
    actorType: SecurityAuditEvent["actorType"];
    targetId?: string;
    correlationId: string;
    outcome: SecurityAuditEvent["outcome"];
    details?: SecurityAuditEvent["details"];
  },
) {
  const event: SecurityAuditEvent = {
    ...input,
    id: createAgentControlPlaneId("audit_agent"),
    occurredAt: new Date().toISOString(),
    details: input.details ?? {},
  };

  return event;
}

export async function mirrorAgentControlPlaneAuditEvent(event: SecurityAuditEvent) {
  try {
    await getInsiderRiskRepository().createAuditEvent(event);
  } catch {
    // The Agent repository remains authoritative when the general audit provider is unavailable.
  }

  return event;
}

export async function auditAgentControlPlaneEvent(input: Parameters<typeof buildAgentControlPlaneAuditEvent>[0]) {
  const event = buildAgentControlPlaneAuditEvent(input);
  await getAgentControlPlaneRepository().createAuditEvent(event);
  await mirrorAgentControlPlaneAuditEvent(event);
  return event;
}
