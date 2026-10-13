import "server-only";

import { buildHuntingCoverage } from "@/domain/truth/hunting-coverage";
import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import { auditAgentControlPlaneEvent } from "@/services/agent-control-plane/audit";
import { createAgentControlPlaneId } from "@/services/agent-control-plane/shared";
import type {
  AgentCommand,
  ExposureAssessmentResponse,
  HuntingFilter,
  HuntingQueryInput,
  SoftwareInventorySnapshot,
} from "@/types/agent-control-plane";
import type { NormalizedTelemetryEvent } from "@/types/insider-risk";
import type { EntityScope } from "@/types/tenancy";
import type { CanonicalSecurityEvent } from "@/types/data-fabric";
import type { SavedHunt, SavedHuntCreateInput } from "@/types/soc";

const RETENTION_HOURS = 168;
const MAX_ROWS = 500;
const SOURCE_LIMITS = { endpoint: 3000, thirdParty: 1000, inventory: 250, exposure: 250, response: 1000 } as const;

type HuntRow = Record<string, string | number | boolean | null>;
type HuntSourceRows = {
  rows: HuntRow[];
  sourceLimit: number;
  sourceTruncated: boolean;
  requestedTimeRangeHours: number;
  effectiveTimeRangeHours: number;
};
type TableDefinition = { description: string; fields: readonly string[] };

const tables: Record<string, TableDefinition> = {
  EndpointEvents: { description: "Normalized endpoint event stream", fields: ["Timestamp", "EventId", "Category", "Action", "CausalityId", "RiskScore", "DeviceId", "UserId"] },
  ProcessEvents: { description: "Process entities and lineage", fields: ["Timestamp", "EventId", "ProcessEntityId", "ParentEntityId", "ProcessName", "Sha256", "CausalityId", "DeviceId", "UserId"] },
  NetworkEvents: { description: "Network metadata without packet content", fields: ["Timestamp", "EventId", "ProcessEntityId", "RemoteAddress", "RemotePort", "Protocol", "CausalityId", "DeviceId", "UserId"] },
  DetectionFindings: { description: "Detection findings with explainable risk", fields: ["Timestamp", "EventId", "RuleId", "Severity", "RiskScore", "CausalityId", "DeviceId", "UserId"] },
  SoftwareInventory: { description: "Installed software inventory metadata", fields: ["ObservedAt", "SnapshotId", "SoftwareId", "Vendor", "Name", "Version", "Architecture", "Scope", "InstallSource"] },
  SoftwareExposure: { description: "Provider-enriched software vulnerability exposure", fields: ["AssessedAt", "CveId", "SoftwareId", "SoftwareName", "SoftwareVersion", "Severity", "CvssScore", "KnownExploited", "ExploitAvailable", "ExposureScore", "Provider"] },
  CausalityChains: { description: "Process-centric causality chain summaries", fields: ["CausalityId", "FirstObservedAt", "LastObservedAt", "EventCount", "RootProcess", "HighestRiskScore"] },
  ResponseActions: { description: "Governed response action audit", fields: ["Timestamp", "CommandId", "Action", "State", "Actor"] },
  ThirdPartyEvents: { description: "OCSF-mapped third-party security events from the Open Data Fabric", fields: ["Timestamp", "EventId", "ConnectorId", "SourceKind", "EventKind", "OcsfClassUid", "Severity", "Actor", "DeviceId", "SourceAddress", "Destination", "CVE", "Message"] },
};

export function getHuntingSchema() {
  return {
    schemaVersion: "hunting-schema-v1" as const,
    retentionHours: RETENTION_HOURS,
    maxRows: MAX_ROWS,
    queryModel: "bounded_read_only_structured_json" as const,
    tables: Object.entries(tables).map(([name, table]) => ({
      name,
      description: table.description,
      fields: table.fields.map((field) => ({ name: field, dataType: "dynamic" })),
    })),
  };
}

function numericRisk(event: NormalizedTelemetryEvent) {
  const value = event.metadata?.explainableRiskScore;
  return typeof value === "number" ? value : 0;
}

async function loadEvents(scope: EntityScope, timeRangeHours: number) {
  const sql = getPostgresClient();
  const effectiveTimeRangeHours = Math.min(timeRangeHours, RETENTION_HOURS);
  const cutoff = new Date(Date.now() - effectiveTimeRangeHours * 3600_000).toISOString();
  const rows = await withRlsScope(sql, scope, (tx) => tx<{ record: NormalizedTelemetryEvent }[]>`
    select record from telemetry_events
    where occurred_at >= ${cutoff}
      and truth_state <> 'simulated'
    order by occurred_at desc
    limit ${SOURCE_LIMITS.endpoint + 1}
  `);
  return {
    events: rows.slice(0, SOURCE_LIMITS.endpoint).map((row) => row.record),
    sourceTruncated: rows.length > SOURCE_LIMITS.endpoint,
    sourceLimit: SOURCE_LIMITS.endpoint,
    requestedTimeRangeHours: timeRangeHours,
    effectiveTimeRangeHours,
  };
}

function causalityRows(events: NormalizedTelemetryEvent[]) {
  const chains = new Map<string, HuntRow>();
  for (const event of events) {
    const id = event.causality?.id ?? event.correlationId;
    if (!id) continue;
    const timestamp = event.occurredAt;
    const existing = chains.get(id) ?? {
      CausalityId: id,
      FirstObservedAt: timestamp,
      LastObservedAt: timestamp,
      EventCount: 0,
      RootProcess: event.process?.name ?? "",
      HighestRiskScore: 0,
    };
    existing.EventCount = Number(existing.EventCount) + 1;
    if (String(timestamp) < String(existing.FirstObservedAt)) existing.FirstObservedAt = timestamp;
    if (String(timestamp) > String(existing.LastObservedAt)) existing.LastObservedAt = timestamp;
    existing.HighestRiskScore = Math.max(Number(existing.HighestRiskScore), numericRisk(event));
    if (!existing.RootProcess && event.process?.name) existing.RootProcess = event.process.name;
    chains.set(id, existing);
  }
  return [...chains.values()];
}

async function rowsForTable(scope: EntityScope, table: string, hours: number): Promise<HuntSourceRows> {
  const effectiveTimeRangeHours = Math.min(hours, RETENTION_HOURS);
  const wrap = (rows: HuntRow[], sourceLimit: number, sourceTruncated: boolean): HuntSourceRows => ({
    rows, sourceLimit, sourceTruncated, requestedTimeRangeHours: hours, effectiveTimeRangeHours,
  });

  if (["EndpointEvents", "ProcessEvents", "NetworkEvents", "DetectionFindings", "CausalityChains"].includes(table)) {
    const loaded = await loadEvents(scope, hours);
    const events = loaded.events;
    let rows: HuntRow[];
    if (table === "EndpointEvents") rows = events.map((event) => ({
      Timestamp: event.occurredAt,
      EventId: event.eventId,
      Category: event.normalized?.category ?? "endpoint",
      Action: event.normalized?.action ?? event.eventType,
      CausalityId: event.causality?.id ?? event.correlationId,
      RiskScore: numericRisk(event),
      DeviceId: event.deviceId ?? "",
      UserId: event.userId ?? event.entityIds?.user ?? "",
    }));
    else if (table === "ProcessEvents") rows = events.filter((event) => event.process).map((event) => ({
      Timestamp: event.occurredAt,
      EventId: event.eventId,
      ProcessEntityId: event.entityIds?.process ?? event.process?.entityId ?? "",
      ParentEntityId: event.entityIds?.parentProcess ?? event.process?.parentEntityId ?? "",
      ProcessName: event.process?.name ?? "",
      Sha256: event.process?.sha256 ?? "",
      CausalityId: event.causality?.id ?? event.correlationId,
      DeviceId: event.deviceId ?? "",
      UserId: event.userId ?? event.entityIds?.user ?? "",
    }));
    else if (table === "NetworkEvents") rows = events.filter((event) => event.destination).map((event) => ({
      Timestamp: event.occurredAt,
      EventId: event.eventId,
      ProcessEntityId: event.entityIds?.process ?? event.process?.entityId ?? "",
      RemoteAddress: event.destination?.domain ?? event.destination?.ip ?? "",
      RemotePort: event.destination?.remotePort ?? 0,
      Protocol: event.destination?.protocol ?? "",
      CausalityId: event.causality?.id ?? event.correlationId,
      DeviceId: event.deviceId ?? "",
      UserId: event.userId ?? event.entityIds?.user ?? "",
    }));
    else if (table === "DetectionFindings") rows = events.filter((event) => event.eventType === "alert_raised" || typeof event.metadata?.explainableRiskScore === "number").map((event) => ({
      Timestamp: event.occurredAt,
      EventId: event.eventId,
      RuleId: typeof event.metadata?.detectionRuleId === "string" ? event.metadata.detectionRuleId : "",
      Severity: event.severity,
      RiskScore: numericRisk(event),
      CausalityId: event.causality?.id ?? event.correlationId,
      DeviceId: event.deviceId ?? "",
      UserId: event.userId ?? event.entityIds?.user ?? "",
    }));
    else rows = causalityRows(events);
    return { ...loaded, rows };
  }

  const sql = getPostgresClient();
  const cutoff = new Date(Date.now() - effectiveTimeRangeHours * 3600_000).toISOString();
  if (table === "ThirdPartyEvents") {
    const records = await withRlsScope(sql, scope, (tx) => tx<{ record: CanonicalSecurityEvent }[]>`
      select record from integration_events where observed_at >= ${cutoff}
      order by observed_at desc limit ${SOURCE_LIMITS.thirdParty + 1}
    `);
    return wrap(records.slice(0, SOURCE_LIMITS.thirdParty).map(({ record }) => ({
      Timestamp: record.observedAt,
      EventId: record.sourceEventId,
      ConnectorId: record.connectorId,
      SourceKind: record.sourceKind,
      EventKind: record.kind,
      OcsfClassUid: record.ocsf.classUid,
      Severity: record.severity,
      Actor: record.actor?.email ?? record.actor?.username ?? record.actor?.userId ?? "",
      DeviceId: record.device?.id ?? record.device?.hostname ?? "",
      SourceAddress: record.source?.ip ?? record.actor?.ip ?? "",
      Destination: record.destination?.domain ?? record.destination?.ip ?? record.destination?.hostname ?? "",
      CVE: record.finding?.cveId ?? "",
      Message: record.message ?? record.finding?.title ?? "",
    })), SOURCE_LIMITS.thirdParty, records.length > SOURCE_LIMITS.thirdParty);
  }
  if (table === "SoftwareInventory") {
    const records = await withRlsScope(sql, scope, (tx) => tx<{ record: SoftwareInventorySnapshot }[]>`
      select record from agent_software_inventory
      where observed_at >= ${cutoff} order by observed_at desc limit ${SOURCE_LIMITS.inventory + 1}
    `);
    return wrap(records.slice(0, SOURCE_LIMITS.inventory).flatMap(({ record }: { record: SoftwareInventorySnapshot }) => record.items.map((item) => ({
      ObservedAt: record.observedAt, SnapshotId: record.snapshotId, SoftwareId: item.softwareId,
      Vendor: item.vendor, Name: item.name, Version: item.version, Architecture: item.architecture,
      Scope: item.scope, InstallSource: item.installSource,
    }))), SOURCE_LIMITS.inventory, records.length > SOURCE_LIMITS.inventory);
  }
  if (table === "SoftwareExposure") {
    const records = await withRlsScope(sql, scope, (tx) => tx<{ record: ExposureAssessmentResponse }[]>`
      select record from agent_exposure_assessments
      where assessed_at >= ${cutoff} order by assessed_at desc limit ${SOURCE_LIMITS.exposure + 1}
    `);
    return wrap(records.slice(0, SOURCE_LIMITS.exposure).flatMap(({ record }: { record: ExposureAssessmentResponse }) => record.findings.map((finding) => ({
      AssessedAt: record.assessedAt, CveId: finding.cveId, SoftwareId: finding.softwareId,
      SoftwareName: finding.softwareName, SoftwareVersion: finding.softwareVersion,
      Severity: finding.severity, CvssScore: finding.cvssScore ?? null,
      KnownExploited: finding.knownExploited, ExploitAvailable: finding.exploitAvailable,
      ExposureScore: finding.exposureScore, Provider: finding.provider,
    }))), SOURCE_LIMITS.exposure, records.length > SOURCE_LIMITS.exposure);
  }
  if (table === "ResponseActions") {
    const records = await withRlsScope(sql, scope, (tx) => tx<{ record: AgentCommand }[]>`
      select record from agent_commands
      where created_at >= ${cutoff} order by created_at desc limit ${SOURCE_LIMITS.response + 1}
    `);
    return wrap(records.slice(0, SOURCE_LIMITS.response).map(({ record }: { record: AgentCommand }) => ({
      Timestamp: record.updatedAt ?? record.createdAt, CommandId: record.id,
      Action: record.commandType, State: record.state, Actor: record.approvedBy ?? record.requestedBy,
    })), SOURCE_LIMITS.response, records.length > SOURCE_LIMITS.response);
  }
  return wrap([], 0, false);
}

function matchesFilter(row: HuntRow, filter: HuntingFilter) {
  if (!(filter.field in row)) return false;
  const actual = row[filter.field];
  const expected = filter.value;
  if (filter.operator === "eq") return String(actual).toLowerCase() === String(expected).toLowerCase();
  if (filter.operator === "neq") return String(actual).toLowerCase() !== String(expected).toLowerCase();
  if (filter.operator === "contains") return String(actual).toLowerCase().includes(String(expected).toLowerCase());
  if (filter.operator === "in") return Array.isArray(expected) && expected.some((value) => String(value).toLowerCase() === String(actual).toLowerCase());
  if (filter.operator === "gte") return Number(actual) >= Number(expected);
  if (filter.operator === "lte") return Number(actual) <= Number(expected);
  return false;
}

export async function runHuntingQuery(scope: EntityScope, input: HuntingQueryInput, actorId: string, correlationId: string, savedQueryId?: string, actorType: "user" | "system" = "user") {
  const startedAt = Date.now();
  const table = tables[input.table];
  if (!table) throw new Error("Unsupported hunting table.");
  for (const filter of input.filters) if (!table.fields.includes(filter.field)) throw new Error(`Unsupported hunting field: ${filter.field}.`);
  const project = input.project.length ? input.project : [...table.fields];
  for (const field of project) if (!table.fields.includes(field)) throw new Error(`Unsupported projected field: ${field}.`);

  const source = await rowsForTable(scope, input.table, input.timeRangeHours);
  let filteredRows = source.rows;
  for (const filter of input.filters) filteredRows = filteredRows.filter((row) => matchesFilter(row, filter));
  const resultLimit = Math.min(input.limit, MAX_ROWS);
  const resultTruncated = filteredRows.length > resultLimit;
  const rows = filteredRows.slice(0, resultLimit).map((row) => Object.fromEntries(project.map((field) => [field, row[field] ?? null])));
  const coverage = buildHuntingCoverage({
    requestedTimeRangeHours: source.requestedTimeRangeHours,
    effectiveTimeRangeHours: source.effectiveTimeRangeHours,
    recordsExamined: source.rows.length,
    matchingRecordsBeforeResultLimit: filteredRows.length,
    returnedRecords: rows.length,
    sourceLimit: source.sourceLimit,
    sourceTruncated: source.sourceTruncated,
    resultLimit,
    resultTruncated,
  });
  const observedAt = new Date().toISOString();
  const audit = {
    id: createAgentControlPlaneId("hunt"), table: input.table, filterCount: input.filters.length,
    rowCount: rows.length, timeRangeHours: input.timeRangeHours, actor: actorId, observedAt, coverage,
  };
  const sql = getPostgresClient();
  const durationMs = Math.max(0, Date.now() - startedAt);
  await withRlsScope(sql, scope, (tx) => tx`
    insert into hunting_query_runs (
      tenant_id, organization_id, environment_id, id, saved_query_id, actor_id,
      table_name, row_count, filter_count, time_range_hours, duration_ms, query, observed_at
    ) values (
      ${scope.tenantId}, ${scope.organizationId}, ${scope.environmentId}, ${audit.id},
      ${savedQueryId ?? null}, ${actorId}, ${input.table}, ${rows.length}, ${input.filters.length},
      ${input.timeRangeHours}, ${durationMs}, ${tx.json(input)}, ${observedAt}
    )
  `);
  await auditAgentControlPlaneEvent({
    ...scope, type: "agent.hunting.query", actorId, actorType, targetId: input.table,
    correlationId, outcome: "success", details: { table: input.table, rowCount: rows.length, filterCount: input.filters.length, durationMs, savedQueryId: savedQueryId ?? null, coverage },
  });
  return { schema: project.map((name) => ({ name, type: "dynamic" })), rows, coverage, audit: { ...audit, durationMs, savedQueryId } };
}

export async function getInvestigationTimeline(scope: EntityScope, causalityId: string) {
  const events = (await loadEvents(scope, RETENTION_HOURS)).events
    .filter((event) => (event.causality?.id ?? event.correlationId) === causalityId)
    .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
  return {
    causalityId,
    items: events.map((event) => ({
      eventId: event.eventId,
      causalityId,
      occurredAt: event.occurredAt,
      category: event.normalized?.category ?? "endpoint",
      action: event.normalized?.action ?? event.eventType,
      title: `${event.normalized?.action ?? event.eventType} · ${event.process?.name ?? event.destination?.domain ?? event.file?.name ?? "endpoint event"}`,
      severity: event.severity,
      riskScore: numericRisk(event),
      mitreTechniques: event.mitre?.map((item) => item.techniqueId) ?? [],
      primaryEntityId: event.entityIds?.process ?? event.entityIds?.file ?? event.entityIds?.destination ?? event.deviceId ?? "",
    })),
  };
}

export async function getInvestigationGraph(scope: EntityScope, causalityId: string) {
  const events = (await loadEvents(scope, RETENTION_HOURS)).events.filter((event) => (event.causality?.id ?? event.correlationId) === causalityId);
  const nodes = new Map<string, { id: string; nodeType: string; label: string; riskScore: number }>();
  const edges = new Map<string, { source: string; target: string; relation: string }>();
  const addNode = (id: string | undefined, nodeType: string, label: string, riskScore: number) => { if (id && !nodes.has(id)) nodes.set(id, { id, nodeType, label, riskScore }); };
  const addEdge = (source: string | undefined, target: string | undefined, relation: string) => { if (source && target) edges.set(`${source}|${target}|${relation}`, { source, target, relation }); };
  for (const event of events) {
    const ids = event.entityIds ?? {};
    const risk = numericRisk(event);
    addNode(ids.process, "process", event.process?.name ?? "Process", risk);
    addNode(ids.parentProcess, "process", event.process?.parentName ?? "Parent process", risk);
    addNode(ids.file, "file", event.file?.name ?? "File", risk);
    addNode(ids.destination, "destination", event.destination?.domain ?? event.destination?.ip ?? "Destination", risk);
    addNode(ids.removableDevice, "removable", event.usb?.product ?? "Removable device", risk);
    addEdge(ids.parentProcess, ids.process, "spawned");
    addEdge(ids.process, ids.file, "touched");
    addEdge(ids.process, ids.destination, "connected");
    addEdge(ids.process, ids.removableDevice, "accessed");
  }
  return { causalityId, nodes: [...nodes.values()], edges: [...edges.values()] };
}


export async function listSavedHunts(scope: EntityScope, actorId: string) {
  const sql = getPostgresClient();
  const rows = await withRlsScope(sql, scope, (tx) => tx<{ record: SavedHunt }[]>`
    select jsonb_build_object(
      'tenantId', tenant_id, 'organizationId', organization_id, 'environmentId', environment_id,
      'id', id, 'name', name, 'description', description, 'ownerId', owner_id,
      'visibility', visibility, 'query', query, 'createdAt', created_at, 'updatedAt', updated_at
    ) as record
    from hunting_saved_queries
    where (visibility='team' or owner_id=${actorId})
    order by updated_at desc
    limit 200
  `);
  return rows.map((row) => row.record);
}

export async function createSavedHunt(scope: EntityScope, actorId: string, input: SavedHuntCreateInput, correlationId: string) {
  const sql = getPostgresClient();
  const now = new Date().toISOString();
  const record: SavedHunt = {
    ...scope, id: createAgentControlPlaneId("saved_hunt"), name: input.name,
    description: input.description ?? "", ownerId: actorId, visibility: input.visibility,
    query: input.query, createdAt: now, updatedAt: now,
  };
  await withRlsScope(sql, scope, (tx) => tx`
    insert into hunting_saved_queries (
      tenant_id, organization_id, environment_id, id, name, description, owner_id, visibility, query, created_at, updated_at
    ) values (
      ${scope.tenantId}, ${scope.organizationId}, ${scope.environmentId}, ${record.id}, ${record.name},
      ${record.description}, ${record.ownerId}, ${record.visibility}, ${tx.json(record.query)}, ${record.createdAt}, ${record.updatedAt}
    )
  `);
  await auditAgentControlPlaneEvent({
    ...scope, type: "agent.hunting.saved", actorId, actorType: "user", targetId: record.id,
    correlationId, outcome: "success", details: { table: record.query.table, visibility: record.visibility },
  });
  return record;
}

export async function listHuntingRuns(scope: EntityScope, limit = 100) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, (tx) => tx`
    select id, saved_query_id as "savedQueryId", actor_id as "actorId", table_name as "table",
      row_count as "rowCount", filter_count as "filterCount", time_range_hours as "timeRangeHours",
      duration_ms as "durationMs", observed_at as "observedAt"
    from hunting_query_runs
    order by observed_at desc limit ${Math.min(limit, 500)}
  `);
}
