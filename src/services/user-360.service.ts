import "server-only";

import { commandSigningPosture } from "@/lib/agents/command-trust";
import { getAgentControlPlaneRepository } from "@/repositories/agent-control-plane.repository.factory";
import { getEndpointSnapshot } from "@/services/endpoint-intelligence.service";
import { getSupportForUser } from "@/services/support-query.service";
import { getDirectoryUserById } from "@/services/user.service";
import type { EntityScope } from "@/types/tenancy";
import type { User360 } from "@/types/user-360";

export async function getUser360(userId: string, scope: EntityScope): Promise<User360 | null> {
  const [user, snapshot] = await Promise.all([
    getDirectoryUserById(userId, scope),
    getEndpointSnapshot(scope, 5_000),
  ]);
  if (!user) return null;

  const deviceIds = new Set(user.devices.map((device) => device.id));
  const agentIds = user.devices.map((device) => device.agentId).filter((value): value is string => Boolean(value));
  const agentIdSet = new Set(agentIds);
  const endpointKeys = user.identityContext?.endpointUserKeys ?? [];
  const endpointKeySet = new Set(endpointKeys);
  const agents = snapshot.agents.filter((agent) => agentIdSet.has(agent.id) || deviceIds.has(agent.deviceId));
  const events = snapshot.events.filter((event) =>
    Boolean(event.deviceId && deviceIds.has(event.deviceId)) || Boolean(event.userId && endpointKeySet.has(event.userId)),
  );
  const incidents = snapshot.incidents.filter((incident) =>
    incident.relatedUserId === user.id || Boolean(incident.relatedDeviceId && deviceIds.has(incident.relatedDeviceId)) || incident.eventIds.some((id) => events.some((event) => event.eventId === id)),
  );

  let commands = [] as User360["commands"];
  try {
    const repository = getAgentControlPlaneRepository();
    const commandGroups = await Promise.all(agentIds.map((agentId) => repository.listCommands(scope, agentId, 100)));
    commands = commandGroups.flat().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 200);
  } catch {
    commands = [];
  }

  let support: User360["support"] = { tickets: [], messages: [], sessions: [] };
  if (process.env.DATABASE_RUNTIME_URL || process.env.DATABASE_URL) {
    try { support = await getSupportForUser(scope, user.identityContext?.iamUserId ?? "", endpointKeys, agentIds); }
    catch { support = { tickets: [], messages: [], sessions: [] }; }
  }

  const priorityCounts = { P0: 0, P1: 0, P2: 0, P3: 0 };
  for (const event of events) if (event.deliveryPriority) priorityCounts[event.deliveryPriority] += 1;
  const trust = commandSigningPosture();
  return {
    user,
    agents,
    events,
    incidents,
    commands,
    support,
    endpointTruth: {
      registryPersistenceEvents: events.filter((event) => event.eventType === "registry_persistence_change").length,
      priorityCounts,
      agentSessionIds: [...new Set(events.map((event) => event.agentSessionId).filter((value): value is string => Boolean(value)))],
      highestTransportSequence: events.reduce<number | undefined>((highest, event) => event.transportSequence === undefined ? highest : Math.max(highest ?? 0, event.transportSequence), undefined),
      sensorFidelity: agents.flatMap((agent) => agent.sensorStates.map((sensor) => ({ agentId: agent.id, sensorId: sensor.id, state: sensor.state, fidelity: sensor.fidelity }))),
      commandTrustConfigured: trust.configured,
      commandTrustKeyId: trust.keyId,
    },
  };
}
