import "server-only";

import { auditAgentControlPlaneEvent } from "@/services/agent-control-plane/audit";
import { buildEntityExposureGraph } from "@/services/soc/entity-graph-builder";
import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import type { NormalizedTelemetryEvent } from "@/types/insider-risk";
import type { ExposureAssessmentResponse, SoftwareInventorySnapshot } from "@/types/agent-control-plane";
import type { EntityCriticalityRecord, SocEntityGraph, SocEntityType, SocEntityCriticality } from "@/types/soc";
import type { EntityScope } from "@/types/tenancy";

type GraphOptions = {
  windowHours?: number;
  maxNodes?: number;
  focusId?: string;
  focusType?: SocEntityType;
};

type IncidentGraphContext = GraphOptions & {
  eventIds: string[];
  causalityId?: string;
  deviceId?: string;
  userId?: string;
};

type CriticalityInput = {
  entityType: SocEntityType;
  entityId: string;
  displayName?: string;
  criticality: SocEntityCriticality;
  rationale: string;
};

function boundedHours(value = 24) { return Math.max(1, Math.min(value, 168)); }
function boundedNodes(value = 220) { return Math.max(25, Math.min(value, 400)); }

async function loadCriticality(scope: EntityScope): Promise<EntityCriticalityRecord[]> {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, (tx) => tx<EntityCriticalityRecord[]>`
    select
      tenant_id as "tenantId", organization_id as "organizationId", environment_id as "environmentId",
      entity_type as "entityType", entity_id as "entityId", display_name as "displayName",
      criticality, source, rationale, updated_by as "updatedBy", created_at as "createdAt", updated_at as "updatedAt"
    from soc_entity_criticality
    where tenant_id=${scope.tenantId}
      and organization_id=${scope.organizationId}
      and environment_id=${scope.environmentId}
    order by updated_at desc
    limit 5000
  `);
}

async function loadAgents(scope: EntityScope) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, (tx) => tx<{ agentId: string; deviceId: string; hostname: string }[]>`
    select id as "agentId", device_id as "deviceId", hostname
    from managed_agents
    where tenant_id=${scope.tenantId}
      and organization_id=${scope.organizationId}
      and environment_id=${scope.environmentId}
    order by last_heartbeat_at desc nulls last
    limit 1000
  `);
}

async function loadLatestInventory(scope: EntityScope) {
  const sql = getPostgresClient();
  const rows = await withRlsScope(sql, scope, (tx) => tx<{ agentId: string; deviceId: string; record: SoftwareInventorySnapshot }[]>`
    select distinct on (agent_id)
      agent_id as "agentId", device_id as "deviceId", record
    from agent_software_inventory
    where tenant_id=${scope.tenantId}
      and organization_id=${scope.organizationId}
      and environment_id=${scope.environmentId}
    order by agent_id, observed_at desc
    limit 1000
  `);
  return rows.map((row) => ({ agentId: row.agentId, deviceId: row.deviceId, snapshot: row.record }));
}

async function loadLatestExposure(scope: EntityScope) {
  const sql = getPostgresClient();
  const rows = await withRlsScope(sql, scope, (tx) => tx<{ agentId: string; deviceId: string; record: ExposureAssessmentResponse }[]>`
    select distinct on (agent_id)
      agent_id as "agentId", device_id as "deviceId", record
    from agent_exposure_assessments
    where tenant_id=${scope.tenantId}
      and organization_id=${scope.organizationId}
      and environment_id=${scope.environmentId}
    order by agent_id, assessed_at desc
    limit 1000
  `);
  return rows.map((row) => ({ agentId: row.agentId, deviceId: row.deviceId, assessment: row.record }));
}

async function loadEvents(scope: EntityScope, windowHours: number) {
  const sql = getPostgresClient();
  const cutoff = new Date(Date.now() - windowHours * 3_600_000).toISOString();
  const rows = await withRlsScope(sql, scope, (tx) => tx<{ record: NormalizedTelemetryEvent }[]>`
    select record from telemetry_events
    where tenant_id=${scope.tenantId}
      and organization_id=${scope.organizationId}
      and environment_id=${scope.environmentId}
      and occurred_at >= ${cutoff}
      and record ->> 'schemaVersion' = '2.0'
    order by occurred_at desc
    limit 3500
  `);
  return rows.map((row) => row.record);
}

async function loadIncidentEvents(scope: EntityScope, context: IncidentGraphContext, windowHours: number) {
  const sql = getPostgresClient();
  const cutoff = new Date(Date.now() - windowHours * 3_600_000).toISOString();
  const eventIds = context.eventIds.length ? context.eventIds : ["__none__"];
  const rows = await withRlsScope(sql, scope, (tx) => tx<{ record: NormalizedTelemetryEvent }[]>`
    select record from telemetry_events
    where tenant_id=${scope.tenantId}
      and organization_id=${scope.organizationId}
      and environment_id=${scope.environmentId}
      and occurred_at >= ${cutoff}
      and record ->> 'schemaVersion' = '2.0'
      and (
        id = any(${eventIds}::text[])
        or (${context.causalityId ?? null}::text is not null and record -> 'causality' ->> 'id' = ${context.causalityId ?? null})
        or (${context.deviceId ?? null}::text is not null and record ->> 'deviceId' = ${context.deviceId ?? null})
        or (${context.userId ?? null}::text is not null and record ->> 'userId' = ${context.userId ?? null})
      )
    order by occurred_at desc
    limit 2200
  `);
  return rows.map((row) => row.record);
}

function focusGraph(graph: SocEntityGraph, focusId?: string): SocEntityGraph {
  if (!focusId || !graph.nodes.some((node) => node.id === focusId)) return graph;
  const adjacency = new Map<string, Set<string>>();
  for (const edge of graph.edges) {
    adjacency.set(edge.source, new Set([...(adjacency.get(edge.source) ?? []), edge.target]));
    adjacency.set(edge.target, new Set([...(adjacency.get(edge.target) ?? []), edge.source]));
  }
  const keep = new Set([focusId]);
  let frontier = new Set([focusId]);
  for (let depth = 0; depth < 2; depth += 1) {
    const next = new Set<string>();
    for (const nodeId of frontier) for (const neighbor of adjacency.get(nodeId) ?? []) if (!keep.has(neighbor)) { keep.add(neighbor); next.add(neighbor); }
    frontier = next;
  }
  for (const path of graph.attackPaths) if (path.nodeIds.includes(focusId)) path.nodeIds.forEach((nodeId) => keep.add(nodeId));
  const nodes = graph.nodes.filter((node) => keep.has(node.id));
  const edges = graph.edges.filter((edge) => keep.has(edge.source) && keep.has(edge.target));
  const attackPaths = graph.attackPaths.filter((path) => path.nodeIds.every((nodeId) => keep.has(nodeId)) && path.nodeIds.includes(focusId));
  return { ...graph, nodes, edges, attackPaths, summary: { ...graph.summary, entities: nodes.length, relationships: edges.length, observedAttackPaths: attackPaths.filter((path) => path.kind === "observed_chain").length, exposureCandidates: attackPaths.filter((path) => path.kind === "exposure_candidate").length } };
}

async function assemble(scope: EntityScope, events: NormalizedTelemetryEvent[], options: GraphOptions) {
  const [agents, inventories, exposures, criticality] = await Promise.all([
    loadAgents(scope), loadLatestInventory(scope), loadLatestExposure(scope), loadCriticality(scope),
  ]);
  const relevantDevices = new Set(events.map((event) => event.deviceId).filter((value): value is string => Boolean(value)));
  const scopedInventories = relevantDevices.size ? inventories.filter((item) => relevantDevices.has(item.deviceId)) : inventories;
  const scopedExposures = relevantDevices.size ? exposures.filter((item) => relevantDevices.has(item.deviceId)) : exposures;
  const graph = buildEntityExposureGraph({ events, agents, inventories: scopedInventories, exposures: scopedExposures, criticality, windowHours: boundedHours(options.windowHours), maxNodes: boundedNodes(options.maxNodes) });
  return focusGraph(graph, options.focusId);
}

export async function getSocEntityExposureGraph(scope: EntityScope, options: GraphOptions = {}) {
  const windowHours = boundedHours(options.windowHours);
  return assemble(scope, await loadEvents(scope, windowHours), { ...options, windowHours });
}

export async function getIncidentEntityExposureGraph(scope: EntityScope, context: IncidentGraphContext) {
  const windowHours = boundedHours(context.windowHours ?? 168);
  return assemble(scope, await loadIncidentEvents(scope, context, windowHours), { ...context, windowHours, maxNodes: Math.min(context.maxNodes ?? 180, 240) });
}

export async function listSocEntityCriticality(scope: EntityScope) { return loadCriticality(scope); }

export async function upsertSocEntityCriticality(scope: EntityScope, actorId: string, input: CriticalityInput, correlationId: string) {
  const sql = getPostgresClient();
  const now = new Date().toISOString();
  const rows = await withRlsScope(sql, scope, (tx) => tx<EntityCriticalityRecord[]>`
    insert into soc_entity_criticality (
      tenant_id, organization_id, environment_id, entity_type, entity_id, display_name,
      criticality, source, rationale, updated_by, created_at, updated_at
    ) values (
      ${scope.tenantId}, ${scope.organizationId}, ${scope.environmentId}, ${input.entityType}, ${input.entityId},
      ${input.displayName ?? null}, ${input.criticality}, 'manual', ${input.rationale}, ${actorId}, ${now}, ${now}
    )
    on conflict (tenant_id, organization_id, environment_id, entity_type, entity_id) do update set
      display_name=excluded.display_name, criticality=excluded.criticality, source='manual',
      rationale=excluded.rationale, updated_by=excluded.updated_by, updated_at=excluded.updated_at
    returning tenant_id as "tenantId", organization_id as "organizationId", environment_id as "environmentId",
      entity_type as "entityType", entity_id as "entityId", display_name as "displayName", criticality,
      source, rationale, updated_by as "updatedBy", created_at as "createdAt", updated_at as "updatedAt"
  `);
  const record = rows[0]!;
  await auditAgentControlPlaneEvent({ ...scope, type: "soc.entity.criticality.updated", actorId, actorType: "user", targetId: input.entityId, correlationId, outcome: "success", details: { entityType: input.entityType, criticality: input.criticality, rationalePresent: Boolean(input.rationale) } });
  return record;
}
