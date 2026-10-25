import type { GraphEdge, GraphEntityType, GraphNode, GraphTone } from "@/components/shared/unified-graph-engine";
import type { Incident, IncidentEntity } from "@/types/incident";

function entityGraphType(type: IncidentEntity["type"]): GraphEntityType {
  if (type === "domain") return "network";
  if (type === "usb") return "device";
  return type;
}

function riskGraphTone(risk: IncidentEntity["riskLevel"]): GraphTone {
  if (risk === "critical") return "danger";
  if (risk === "high" || risk === "medium") return "warning";
  return "info";
}

export function buildIncidentGraph(incident: Incident) {
  const nodes: GraphNode[] = [
    {
      id: incident.id,
      label: incident.id,
      subtitle: incident.title,
      entityType: "incident",
      tone: incident.severity === "critical" ? "danger" : incident.severity === "high" ? "warning" : "info",
      source: incident.source,
    },
    ...incident.entities.map(
      (entity): GraphNode => ({
        id: entity.id,
        label: entity.name,
        subtitle: entity.subtitle,
        entityType: entityGraphType(entity.type),
        tone: riskGraphTone(entity.riskLevel),
        source: "incident entity",
      }),
    ),
    ...incident.evidence.map(
      (item): GraphNode => ({
        id: item.id,
        label: item.title,
        subtitle: item.source,
        entityType: "generic",
        tone: item.confidence >= 85 ? "success" : "info",
        source: item.source,
        meta: `${item.type} evidence · ${item.confidence}% confidence`,
        observedAt: item.capturedAt,
      }),
    ),
  ];
  const edges: GraphEdge[] = [
    ...incident.entities.map(
      (entity): GraphEdge => ({
        id: `${incident.id}-${entity.id}`,
        source: incident.id,
        target: entity.id,
        label: "affects",
        origin: "provider",
        verified: true,
      }),
    ),
    ...incident.evidence.map(
      (item): GraphEdge => ({
        id: `${item.id}-${incident.id}`,
        source: item.id,
        target: incident.id,
        label: "supports",
        origin: "observed",
        verified: item.confidence >= 85,
        confidence: item.confidence,
        evidenceSource: item.source,
      }),
    ),
  ];
  return { nodes, edges };
}
