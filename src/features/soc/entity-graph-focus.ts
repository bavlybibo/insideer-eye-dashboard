import type { SocEntityGraph, SocEntityGraphEdge } from "@/types/soc";

export type EntityGraphScope = "focus" | "expanded" | "all";

const scopeLimits: Record<EntityGraphScope, number> = {
  focus: 28,
  expanded: 48,
  all: 80,
};

function edgeValue(edge: SocEntityGraphEdge) {
  return (edge.verified ? 1_000 : 0) + edge.confidence * 100 + (edge.evidenceClass === "observed" ? 40 : 0);
}

export function focusEntityGraph(graph: SocEntityGraph, focusId: string, scope: EntityGraphScope) {
  const nodeById = new Map(graph.nodes.map((node) => [node.id, node]));
  const focus = nodeById.get(focusId) ?? [...graph.nodes].sort((left, right) => right.riskScore - left.riskScore)[0];
  if (!focus) return { ...graph, nodes: [], edges: [] };

  const limit = scopeLimits[scope];
  const rankedEdges = [...graph.edges].sort((left, right) => {
    const leftOther = nodeById.get(left.source === focus.id ? left.target : left.source);
    const rightOther = nodeById.get(right.source === focus.id ? right.target : right.source);
    return edgeValue(right) + (rightOther?.riskScore ?? 0) - edgeValue(left) - (leftOther?.riskScore ?? 0);
  });
  const keep = new Set([focus.id]);

  const addIncident = (nodeIds: Set<string>, verifiedOnly: boolean) => {
    for (const edge of rankedEdges) {
      if (keep.size >= limit) break;
      if (verifiedOnly && !edge.verified) continue;
      if (nodeIds.has(edge.source) && !keep.has(edge.target)) keep.add(edge.target);
      if (nodeIds.has(edge.target) && !keep.has(edge.source)) keep.add(edge.source);
    }
  };

  addIncident(new Set([focus.id]), true);
  if (scope !== "focus") addIncident(new Set(keep), true);
  if (scope === "all") addIncident(new Set(keep), false);

  const nodes = graph.nodes.filter((node) => keep.has(node.id));
  const edges = graph.edges.filter((edge) => keep.has(edge.source) && keep.has(edge.target));
  return { ...graph, nodes, edges };
}
