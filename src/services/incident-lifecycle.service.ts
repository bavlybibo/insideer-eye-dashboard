import "server-only";

import { getCorrelationId } from "@/lib/api/request";
import { getAgentControlPlaneRepository } from "@/repositories/agent-control-plane.repository.factory";
import { getInsiderRiskRepository } from "@/repositories/insider-risk.repository.factory";
import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import { RepositoryError } from "@/repositories/repository-error";
import { createAgentCommand } from "@/services/agent-control-plane.service";
import { recordSecurityAuditEvent } from "@/services/insider-risk/audit.service";
import type { IncidentActionRequest } from "@/types/incident";
import type { InsiderIncident } from "@/types/insider-risk";
import type { EntityScope } from "@/types/tenancy";
import type { SessionUser } from "@/types/user";

const lifecycleActions = new Set<IncidentActionRequest["action"]>([
  "assign",
  "start-investigation",
  "contain",
  "monitor",
  "resolve",
  "false-positive",
]);

function applyLifecycleAction(
  incident: InsiderIncident,
  input: IncidentActionRequest,
): InsiderIncident {
  const now = new Date().toISOString();
  const next: InsiderIncident = {
    ...incident,
    updatedAt: now,
    version: incident.version + 1,
  };

  if (input.action === "assign") next.ownerId = input.assignee;
  if (input.action === "start-investigation") {
    next.status = "investigating";
    next.ownerId = input.assignee ?? next.ownerId;
  }
  if (input.action === "contain") next.status = "contained";
  if (input.action === "monitor") next.status = "monitoring";
  if (input.action === "resolve") next.status = "resolved";
  if (input.action === "false-positive") {
    next.status = "resolved";
    next.disposition = "false_positive";
  }
  return next;
}

async function persistIncident(scope: EntityScope, incident: InsiderIncident) {
  const sql = getPostgresClient();
  const rows = await withRlsScope(sql, scope, (tx) => tx<{ record: InsiderIncident }[]>`
    update insider_incidents
    set status = ${incident.status},
        updated_at = ${incident.updatedAt},
        record = ${tx.json(incident)}
    where id = ${incident.id}
    returning record
  `);
  if (!rows[0]) throw new RepositoryError("RESOURCE_NOT_FOUND", "Incident not found.");
  return rows[0].record;
}

export async function executeIncidentAction(input: {
  request: Request;
  payload: IncidentActionRequest;
  actor: SessionUser;
  scope: EntityScope;
}) {
  const repository = getInsiderRiskRepository();
  const incident = await repository.getIncident(input.scope, input.payload.incidentId);
  if (!incident) throw new RepositoryError("RESOURCE_NOT_FOUND", "Incident not found.");
  const correlationId = getCorrelationId(input.request);

  if (input.payload.action === "revoke-sessions") {
    throw new RepositoryError(
      "PROVIDER_UNAVAILABLE",
      "Session revocation requires an authoritative identity provider such as Entra ID, Active Directory or LDAP.",
      { executed: false, providerRequired: "Identity Provider" },
    );
  }

  if (input.payload.action === "isolate-devices") {
    if (!incident.relatedDeviceId) {
      throw new RepositoryError("RESOURCE_NOT_FOUND", "The incident is not associated with a managed device.");
    }
    const agent = await getAgentControlPlaneRepository().getAgentByDeviceId(input.scope, incident.relatedDeviceId);
    if (!agent) throw new RepositoryError("AGENT_NOT_FOUND", "No connected Agent is associated with the incident device.");
    if (!agent.capabilities.includes("typed_containment_commands")) {
      throw new RepositoryError(
        "PROVIDER_UNAVAILABLE",
        "The associated endpoint does not advertise governed typed containment. Connect an Agent that advertises the required containment capability or use a connected EDR/MDM provider.",
        { executed: false, providerRequired: "Negotiated Agent typed containment or EDR/MDM" },
      );
    }
    const command = await createAgentCommand({
      scope: input.scope,
      agentId: agent.id,
      actor: input.actor,
      correlationId,
      command: {
        commandType: "isolate_network",
        reason: input.payload.note?.trim() || `Contain network access for incident ${incident.id}`,
        idempotencyKey: input.payload.idempotencyKey ?? crypto.randomUUID(),
        expiresInMinutes: 15,
        parameters: { autoReleaseSeconds: 300 },
      },
    });
    await recordSecurityAuditEvent({
      ...input.scope,
      type: "incident.network_isolation_requested",
      actorId: input.actor.id,
      actorType: "user",
      targetId: incident.id,
      correlationId,
      outcome: "pending",
      details: { commandId: command.id, agentId: agent.id, deviceId: incident.relatedDeviceId, autoReleaseSeconds: 300 },
    });
    return { incident, command, executed: true };
  }

  if (input.payload.action === "collect-evidence") {
    if (!incident.relatedDeviceId) {
      throw new RepositoryError("RESOURCE_NOT_FOUND", "The incident is not associated with a managed device.");
    }
    const agent = await getAgentControlPlaneRepository().getAgentByDeviceId(input.scope, incident.relatedDeviceId);
    if (!agent) throw new RepositoryError("AGENT_NOT_FOUND", "No connected Agent is associated with the incident device.");
    const command = await createAgentCommand({
      scope: input.scope,
      agentId: agent.id,
      actor: input.actor,
      correlationId,
      command: {
        commandType: "collect_snapshot",
        reason: input.payload.note?.trim() || `Collect evidence for incident ${incident.id}`,
        idempotencyKey: input.payload.idempotencyKey ?? crypto.randomUUID(),
        expiresInMinutes: 30,
      },
    });
    await recordSecurityAuditEvent({
      ...input.scope,
      type: "incident.evidence_collection_requested",
      actorId: input.actor.id,
      actorType: "user",
      targetId: incident.id,
      correlationId,
      outcome: "pending",
      details: { commandId: command.id, agentId: agent.id, deviceId: incident.relatedDeviceId },
    });
    return { incident, command, executed: true };
  }

  if (!lifecycleActions.has(input.payload.action)) {
    throw new RepositoryError("PROVIDER_UNAVAILABLE", "This incident operation has no connected execution provider.", { executed: false });
  }

  const updated = await persistIncident(input.scope, applyLifecycleAction(incident, input.payload));
  await recordSecurityAuditEvent({
    ...input.scope,
    type: "incident.lifecycle_changed",
    actorId: input.actor.id,
    actorType: "user",
    targetId: incident.id,
    correlationId,
    outcome: "success",
    details: {
      action: input.payload.action,
      status: updated.status,
      ownerId: updated.ownerId ?? null,
      disposition: updated.disposition ?? null,
      note: input.payload.note?.trim() || null,
    },
  });
  return { incident: updated, executed: true };
}
