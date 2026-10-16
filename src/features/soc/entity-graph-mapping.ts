import type { GraphEdge, GraphNode, GraphTone } from "@/components/shared/unified-graph-engine";
import type { SocEntityGraph, SocEntityGraphNode } from "@/types/soc";

export function entityRiskTone(score: number): GraphTone {
  if (score >= 85) return "danger";
  if (score >= 70) return "warning";
  if (score >= 45) return "info";
  return "neutral";
}

export function criticalityLabel(node: SocEntityGraphNode) {
  if (node.criticality === "unclassified") return "Unclassified";
  return `${node.criticality.replace("tier", "Tier ")}${node.criticalitySource === "inherited" ? " inherited" : ""}`;
}

export function mapEntityGraph(graph: SocEntityGraph): { nodes: GraphNode[]; edges: GraphEdge[] } {
  return {
    nodes: graph.nodes.map((node) => ({
      id: node.id,
      label: node.label,
      subtitle: `${node.entityType} · ${criticalityLabel(node)}`,
      entityType: node.entityType,
      tone: entityRiskTone(node.riskScore),
      source: node.source,
      observedAt: node.observedAt,
      technicalId: node.id,
      riskScore: node.riskScore,
      criticality: node.criticality,
      criticalitySource: node.criticalitySource,
      evidenceCount: node.evidenceCount,
      meta: `Risk ${node.riskScore}/100 · ${criticalityLabel(node)} · ${node.evidenceCount} evidence reference(s)${node.meta ? ` · ${node.meta}` : ""}`,
    })),
    edges: graph.edges.map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      label: edge.relation.replaceAll("_", " "),
      tone: edge.evidenceClass === "exposure" ? "warning" : edge.evidenceClass === "inventory" ? "info" : "neutral",
      strength: edge.evidenceClass === "observed" ? 2.2 : 1.6,
      evidenceSource: edge.evidenceSource,
      observedAt: edge.observedAt,
      origin: edge.evidenceClass === "observed" ? "observed" : "provider",
      verified: edge.verified,
      confidence: Math.round(edge.confidence * 100),
    })),
  };
}
