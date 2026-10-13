import type { NormalizedTelemetryEvent } from "@/types/insider-risk";
import type {
  EntityCriticalityRecord,
  SocAttackPath,
  SocEntityCriticality,
  SocEntityGraphEdge,
  SocEntityGraphNode,
  SocEntityType,
} from "@/types/soc";
import type { ExposureAssessmentResponse, SoftwareInventorySnapshot } from "@/types/agent-control-plane";

type AgentLabel = { agentId: string; deviceId: string; hostname: string };
type InventoryInput = { agentId: string; deviceId: string; snapshot: SoftwareInventorySnapshot };
type ExposureInput = { agentId: string; deviceId: string; assessment: ExposureAssessmentResponse };

type BuilderInput = {
  events: NormalizedTelemetryEvent[];
  agents: AgentLabel[];
  inventories: InventoryInput[];
  exposures: ExposureInput[];
  criticality: EntityCriticalityRecord[];
  windowHours: number;
  maxNodes: number;
};

const severityRisk = { informational: 5, low: 20, medium: 45, high: 72, critical: 92 } as const;
const criticalityWeight: Record<SocEntityCriticality, number> = { tier0: 100, tier1: 82, tier2: 60, tier3: 35, unclassified: 0 };
const sourceRank = { unclassified: 0, inherited: 1, explicit: 2 } as const;

function scalar(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function numeric(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function eventRisk(event: NormalizedTelemetryEvent) {
  const metadata = event.metadata ?? {};
  return Math.max(0, Math.min(100,
    numeric(metadata.detectionRiskScore)
      ?? numeric(metadata.riskScore)
      ?? numeric(metadata.score)
      ?? severityRisk[event.severity],
  ));
}

function entityId(type: SocEntityType, value: string | undefined) {
  if (!value) return undefined;
  const normalized = type === "domain" ? value.toLowerCase() : value;
  return `${type}:${normalized}`;
}

function criticalityMap(records: EntityCriticalityRecord[]) {
  return new Map(records.map((record) => [record.entityId, record]));
}

function inheritedCriticality(deviceNodeId: string | undefined, explicit: Map<string, EntityCriticalityRecord>) {
  const record = deviceNodeId ? explicit.get(deviceNodeId) : undefined;
  return record && record.criticality !== "unclassified"
    ? { criticality: record.criticality, criticalitySource: "inherited" as const }
    : { criticality: "unclassified" as const, criticalitySource: "unclassified" as const };
}

function explicitOr(
  id: string,
  explicit: Map<string, EntityCriticalityRecord>,
  fallback: { criticality: SocEntityCriticality; criticalitySource: "inherited" | "unclassified" },
) {
  const record = explicit.get(id);
  return record
    ? { criticality: record.criticality, criticalitySource: "explicit" as const }
    : fallback;
}

function mergeNode(current: SocEntityGraphNode | undefined, next: SocEntityGraphNode): SocEntityGraphNode {
  if (!current) return next;
  const nextSourceWins = sourceRank[next.criticalitySource] > sourceRank[current.criticalitySource];
  return {
    ...current,
    label: current.label || next.label,
    subtitle: current.subtitle || next.subtitle,
    riskScore: Math.max(current.riskScore, next.riskScore),
    criticality: nextSourceWins ? next.criticality : current.criticality,
    criticalitySource: nextSourceWins ? next.criticalitySource : current.criticalitySource,
    evidenceCount: current.evidenceCount + next.evidenceCount,
    observedAt: !current.observedAt || (next.observedAt && next.observedAt > current.observedAt) ? next.observedAt : current.observedAt,
    source: current.source === next.source ? current.source : "correlated evidence",
    meta: current.meta ?? next.meta,
    attributes: { ...(current.attributes ?? {}), ...(next.attributes ?? {}) },
  };
}

function mergeEdge(current: SocEntityGraphEdge | undefined, next: SocEntityGraphEdge): SocEntityGraphEdge {
  if (!current) return next;
  return {
    ...current,
    verified: current.verified || next.verified,
    confidence: Math.max(current.confidence, next.confidence),
    observedAt: !current.observedAt || (next.observedAt && next.observedAt > current.observedAt) ? next.observedAt : current.observedAt,
    eventIds: Array.from(new Set([...current.eventIds, ...next.eventIds])).slice(0, 12),
  };
}

function findPaths(nodes: SocEntityGraphNode[], edges: SocEntityGraphEdge[]): SocAttackPath[] {
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const edgeById = new Map(edges.map((edge) => [edge.id, edge]));
  const adjacency = new Map<string, Array<{ nodeId: string; edgeId: string }>>();
  for (const edge of edges) {
    adjacency.set(edge.source, [...(adjacency.get(edge.source) ?? []), { nodeId: edge.target, edgeId: edge.id }]);
    adjacency.set(edge.target, [...(adjacency.get(edge.target) ?? []), { nodeId: edge.source, edgeId: edge.id }]);
  }

  const targets = nodes.filter((node) => node.criticalitySource === "explicit" && ["tier0", "tier1"].includes(node.criticality));
  const sources = nodes.filter((node) => node.riskScore >= 70 && !targets.some((target) => target.id === node.id));
  const paths: SocAttackPath[] = [];

  for (const source of sources.slice(0, 80)) {
    for (const target of targets.slice(0, 40)) {
      const queue: Array<{ nodeId: string; nodeIds: string[]; edgeIds: string[] }> = [{ nodeId: source.id, nodeIds: [source.id], edgeIds: [] }];
      const visited = new Set([source.id]);
      let found: { nodeIds: string[]; edgeIds: string[] } | undefined;
      while (queue.length && !found) {
        const current = queue.shift()!;
        if (current.edgeIds.length >= 5) continue;
        for (const neighbor of adjacency.get(current.nodeId) ?? []) {
          if (visited.has(neighbor.nodeId)) continue;
          const nodeIds = [...current.nodeIds, neighbor.nodeId];
          const edgeIds = [...current.edgeIds, neighbor.edgeId];
          if (neighbor.nodeId === target.id) { found = { nodeIds, edgeIds }; break; }
          visited.add(neighbor.nodeId);
          queue.push({ nodeId: neighbor.nodeId, nodeIds, edgeIds });
        }
      }
      if (!found) continue;
      const pathEdges = found.edgeIds.map((id) => edgeById.get(id)).filter((edge): edge is SocEntityGraphEdge => Boolean(edge));
      const exposure = pathEdges.some((edge) => edge.evidenceClass === "exposure") || nodeById.get(source.id)?.attributes?.exposureFinding === true;
      const confidence = Math.round(Math.min(...pathEdges.map((edge) => edge.confidence), 1) * 100);
      const score = Math.min(100, Math.round(source.riskScore * 0.6 + criticalityWeight[target.criticality] * 0.4));
      const sourceLabel = nodeById.get(source.id)?.label ?? source.id;
      const targetLabel = nodeById.get(target.id)?.label ?? target.id;
      paths.push({
        id: `path:${source.id}:${target.id}`,
        kind: exposure ? "exposure_candidate" : "observed_chain",
        state: exposure ? "candidate" : "observed",
        score,
        confidence,
        sourceNodeId: source.id,
        targetNodeId: target.id,
        nodeIds: found.nodeIds,
        edgeIds: found.edgeIds,
        summary: exposure
          ? `${sourceLabel} is connected to critical asset ${targetLabel} through provider-backed exposure/inventory relationships; this is not proof of exploitation.`
          : `Observed endpoint relationships connect elevated-risk entity ${sourceLabel} to critical asset ${targetLabel}.`,
        reasons: [
          `Source risk ${source.riskScore}/100`,
          `Target criticality ${target.criticality.toUpperCase()}`,
          exposure ? "Includes exposure applicability evidence" : "Uses observed endpoint relationships only",
        ],
      });
    }
  }

  return paths
    .sort((left, right) => right.score - left.score || right.confidence - left.confidence)
    .filter((path, index, all) => all.findIndex((candidate) => candidate.sourceNodeId === path.sourceNodeId && candidate.targetNodeId === path.targetNodeId && candidate.kind === path.kind) === index)
    .slice(0, 30);
}

export function buildEntityExposureGraph(input: BuilderInput) {
  const nodes = new Map<string, SocEntityGraphNode>();
  const edges = new Map<string, SocEntityGraphEdge>();
  const explicit = criticalityMap(input.criticality);
  const hostnameByDevice = new Map(input.agents.map((agent) => [agent.deviceId, agent.hostname]));

  const addNode = (node: SocEntityGraphNode) => nodes.set(node.id, mergeNode(nodes.get(node.id), node));
  const addEdge = (edge: Omit<SocEntityGraphEdge, "id">) => {
    const id = `${edge.source}|${edge.target}|${edge.relation}|${edge.evidenceClass}`;
    edges.set(id, mergeEdge(edges.get(id), { ...edge, id }));
  };

  for (const event of input.events) {
    const ids = event.entityIds ?? {};
    const risk = eventRisk(event);
    const deviceRaw = event.deviceId ?? ids.device;
    const device = entityId("device", deviceRaw);
    const userRaw = event.userId ?? ids.user ?? event.process?.userSidHash;
    const user = entityId("user", userRaw);
    const process = entityId("process", ids.process ?? event.process?.entityId);
    const parentProcess = entityId("process", ids.parentProcess ?? event.process?.parentEntityId);
    const file = entityId("file", ids.file ?? event.file?.sha256 ?? event.file?.pathHash);
    const domain = entityId("domain", event.destination?.domain);
    const ip = entityId("ip", event.destination?.ip);
    const inherited = inheritedCriticality(device, explicit);
    const observedAt = event.occurredAt;

    if (device) addNode({ id: device, entityType: "device", label: hostnameByDevice.get(deviceRaw ?? "") ?? deviceRaw ?? "Device", subtitle: event.source, riskScore: risk, ...explicitOr(device, explicit, { criticality: "unclassified", criticalitySource: "unclassified" }), evidenceCount: 1, observedAt, source: "endpoint telemetry" });
    if (user) addNode({ id: user, entityType: "user", label: scalar(event.metadata.userDisplayName) ?? userRaw ?? "Pseudonymous user", subtitle: "Endpoint-attributed identity", riskScore: risk, ...explicitOr(user, explicit, { criticality: "unclassified", criticalitySource: "unclassified" }), evidenceCount: 1, observedAt, source: "endpoint telemetry" });
    if (process) addNode({ id: process, entityType: "process", label: event.process?.name ?? "Process", subtitle: event.process?.publisher ?? event.process?.signatureStatus, riskScore: risk, ...explicitOr(process, explicit, inherited), evidenceCount: 1, observedAt, source: "process telemetry", attributes: { pid: event.process?.pid ?? null, privileged: event.process?.privileged ?? false } });
    if (parentProcess) addNode({ id: parentProcess, entityType: "process", label: event.process?.parentName ?? "Parent process", riskScore: risk, ...explicitOr(parentProcess, explicit, inherited), evidenceCount: 1, observedAt, source: "process telemetry" });
    if (file) addNode({ id: file, entityType: "file", label: event.file?.name ?? event.file?.sha256?.slice(0, 16) ?? "File", subtitle: event.file?.classification, riskScore: risk, ...explicitOr(file, explicit, inherited), evidenceCount: 1, observedAt, source: "file telemetry", attributes: { sha256: event.file?.sha256 ?? null, sizeBytes: event.file?.sizeBytes ?? null } });
    if (domain) addNode({ id: domain, entityType: "domain", label: event.destination?.domain ?? "Domain", subtitle: event.destination?.category, riskScore: risk, ...explicitOr(domain, explicit, { criticality: "unclassified", criticalitySource: "unclassified" }), evidenceCount: 1, observedAt, source: "network telemetry" });
    if (ip) addNode({ id: ip, entityType: "ip", label: event.destination?.ip ?? "IP", subtitle: event.destination?.addressScope, riskScore: risk, ...explicitOr(ip, explicit, { criticality: "unclassified", criticalitySource: "unclassified" }), evidenceCount: 1, observedAt, source: "network telemetry", attributes: { remotePort: event.destination?.remotePort ?? null, protocol: event.destination?.protocol ?? null } });

    const edgeBase = { evidenceClass: "observed" as const, verified: event.truthState === "provider_observed", confidence: Math.max(0.35, Math.min(1, event.confidence / 100)), observedAt, evidenceSource: event.source, eventIds: [event.eventId] };
    if (user && device) addEdge({ source: user, target: device, relation: event.eventType === "user_login" ? "authenticated_on" : "observed_on", ...edgeBase });
    if (device && process) addEdge({ source: device, target: process, relation: "executed", ...edgeBase });
    if (parentProcess && process) addEdge({ source: parentProcess, target: process, relation: "spawned", ...edgeBase });
    if (process && file) addEdge({ source: process, target: file, relation: "touched", ...edgeBase });
    if (process && domain) addEdge({ source: process, target: domain, relation: "connected", ...edgeBase });
    if (process && ip) addEdge({ source: process, target: ip, relation: "connected", ...edgeBase });
    if (domain && ip) addEdge({ source: domain, target: ip, relation: "resolved_to", ...edgeBase });
  }

  const exposedSoftwareIds = new Set(input.exposures.flatMap((entry) => entry.assessment.findings.map((finding) => finding.softwareId)));

  for (const inventory of input.inventories) {
    const device = entityId("device", inventory.deviceId);
    const inherited = inheritedCriticality(device, explicit);
    if (device) addNode({ id: device, entityType: "device", label: hostnameByDevice.get(inventory.deviceId) ?? inventory.deviceId, riskScore: 0, ...explicitOr(device, explicit, { criticality: "unclassified", criticalitySource: "unclassified" }), evidenceCount: 1, observedAt: inventory.snapshot.observedAt, source: "software inventory" });
    for (const item of inventory.snapshot.items) {
      if (!exposedSoftwareIds.has(item.softwareId)) continue;
      const software = entityId("software", item.softwareId)!;
      addNode({ id: software, entityType: "software", label: item.name, subtitle: `${item.vendor} · ${item.version}`, riskScore: 0, ...explicitOr(software, explicit, inherited), evidenceCount: 1, observedAt: item.observedAt, source: "software inventory", attributes: { version: item.version, vendor: item.vendor, cpeMapped: Boolean(item.productCodeCpe) } });
      if (device) addEdge({ source: software, target: device, relation: "installed_on", evidenceClass: "inventory", verified: true, confidence: 1, observedAt: item.observedAt, evidenceSource: "software inventory", eventIds: [] });
    }
  }

  for (const exposure of input.exposures) {
    const inventory = input.inventories.find((item) => item.agentId === exposure.agentId);
    const device = entityId("device", exposure.deviceId);
    const inherited = inheritedCriticality(device, explicit);
    for (const finding of exposure.assessment.findings) {
      const software = entityId("software", finding.softwareId)!;
      const vulnerability = entityId("vulnerability", finding.cveId)!;
      addNode({ id: software, entityType: "software", label: finding.softwareName, subtitle: finding.softwareVersion, riskScore: finding.exposureScore, ...explicitOr(software, explicit, inherited), evidenceCount: 1, observedAt: exposure.assessment.assessedAt, source: "exposure provider", attributes: { exposureFinding: true } });
      addNode({ id: vulnerability, entityType: "vulnerability", label: finding.cveId, subtitle: finding.knownExploited ? "Known exploited" : finding.severity, riskScore: finding.exposureScore, ...explicitOr(vulnerability, explicit, inherited), evidenceCount: 1, observedAt: finding.providerUpdatedAt, source: finding.provider, meta: finding.scoreReasons.join(" · "), attributes: { exposureFinding: true, knownExploited: finding.knownExploited, exploitAvailable: finding.exploitAvailable, ransomwareObserved: finding.ransomwareObserved, cvssScore: finding.cvssScore ?? null } });
      addEdge({ source: vulnerability, target: software, relation: "affects", evidenceClass: "exposure", verified: true, confidence: 0.9, observedAt: exposure.assessment.assessedAt, evidenceSource: finding.provider, eventIds: [] });
      if (device && !inventory?.snapshot.items.some((item) => item.softwareId === finding.softwareId)) {
        addEdge({ source: software, target: device, relation: "installed_on", evidenceClass: "inventory", verified: true, confidence: 0.95, observedAt: exposure.assessment.assessedAt, evidenceSource: "exposure assessment inventory reference", eventIds: [] });
      }
    }
  }

  const rankedNodes = [...nodes.values()].sort((left, right) => {
    const criticalityDelta = criticalityWeight[right.criticality] - criticalityWeight[left.criticality];
    return criticalityDelta || right.riskScore - left.riskScore || right.evidenceCount - left.evidenceCount;
  });
  const keep = new Set(rankedNodes.slice(0, input.maxNodes).map((node) => node.id));
  const boundedEdges = [...edges.values()].filter((edge) => keep.has(edge.source) && keep.has(edge.target)).slice(0, input.maxNodes * 4);
  const boundedNodes = rankedNodes.filter((node) => keep.has(node.id));
  const attackPaths = findPaths(boundedNodes, boundedEdges);
  return {
    generatedAt: new Date().toISOString(),
    windowHours: input.windowHours,
    nodes: boundedNodes,
    edges: boundedEdges,
    attackPaths,
    summary: {
      entities: boundedNodes.length,
      relationships: boundedEdges.length,
      explicitCriticalAssets: boundedNodes.filter((node) => node.criticalitySource === "explicit" && ["tier0", "tier1"].includes(node.criticality)).length,
      elevatedRiskEntities: boundedNodes.filter((node) => node.riskScore >= 70).length,
      observedAttackPaths: attackPaths.filter((path) => path.kind === "observed_chain").length,
      exposureCandidates: attackPaths.filter((path) => path.kind === "exposure_candidate").length,
      truncated: nodes.size > boundedNodes.length,
    },
  };
}
