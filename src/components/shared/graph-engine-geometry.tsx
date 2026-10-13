import type { GraphEdge, GraphEntityType, GraphNode, GraphTone } from "@/components/shared/graph-engine-types";

export const toneStroke: Record<GraphTone, string> = {
  neutral: "var(--muted-foreground)",
  info: "var(--info)",
  success: "var(--success)",
  warning: "var(--warning)",
  danger: "var(--danger)",
  ai: "var(--ai-purple)",
};

export const relationName = (edge: GraphEdge) => edge.label?.trim() || "Relationship";

export function inferEntityType(node: GraphNode): GraphEntityType {
  if (node.entityType) return node.entityType;
  const value = `${node.group ?? ""} ${node.subtitle ?? ""} ${node.label}`.toLowerCase();
  if (value.includes("user") || value.includes("identity") || value.includes("employee")) return "user";
  if (value.includes("device") || value.includes("endpoint") || value.includes("host")) return "device";
  if (value.includes("agent") || value.includes("sensor")) return "agent";
  if (value.includes("application") || value.includes(" app")) return "application";
  if (value.includes("file") || value.includes("document")) return "file";
  if (value.includes("network") || value.includes("domain") || value.includes("connection")) return "network";
  if (value.includes("policy") || value.includes("control")) return "policy";
  if (value.includes("alert") || value.includes("observation")) return "alert";
  if (value.includes("incident") || value.includes("case")) return "incident";
  if (value.includes("ai") || value.includes("inference")) return "ai";
  if (value.includes("action") || value.includes("response") || value.includes("contain")) return "action";
  if (value.includes("provider") || value.includes("integration")) return "provider";
  return "generic";
}

export function topologicalLevels(nodes: GraphNode[], edges: GraphEdge[]) {
  const ids = new Set(nodes.map((node) => node.id));
  const incoming = new Map(nodes.map((node) => [node.id, 0]));
  const outgoing = new Map(nodes.map((node) => [node.id, [] as string[]]));
  edges.forEach((edge) => {
    if (!ids.has(edge.source) || !ids.has(edge.target)) return;
    incoming.set(edge.target, (incoming.get(edge.target) ?? 0) + 1);
    outgoing.get(edge.source)?.push(edge.target);
  });
  const queue = nodes.filter((node) => (incoming.get(node.id) ?? 0) === 0).map((node) => node.id);
  if (!queue.length && nodes[0]) queue.push(nodes[0].id);
  const level = new Map<string, number>();
  queue.forEach((id) => level.set(id, 0));
  let cursor = 0;
  while (cursor < queue.length) {
    const id = queue[cursor++];
    const current = level.get(id) ?? 0;
    for (const target of outgoing.get(id) ?? []) {
      incoming.set(target, Math.max(0, (incoming.get(target) ?? 1) - 1));
      level.set(target, Math.max(level.get(target) ?? 0, current + 1));
      if ((incoming.get(target) ?? 0) === 0) queue.push(target);
    }
  }
  nodes.forEach((node, index) => {
    if (!level.has(node.id)) level.set(node.id, Math.max(0, index % 5));
  });
  return level;
}


function stableSeed(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash >>> 0);
}

/** Lightweight deterministic force simulation for provider-backed relationship sets. */
export function forceLayout(nodes: GraphNode[], edges: GraphEdge[]) {
  const centerX = 500;
  const centerY = 260;
  const positions = new Map<string, { x: number; y: number }>();
  const velocity = new Map<string, { x: number; y: number }>();
  const pinned = new Set(nodes.filter((node) => node.pinned || (typeof node.x === "number" && typeof node.y === "number")).map((node) => node.id));
  const count = Math.max(1, nodes.length);

  nodes.forEach((node, index) => {
    if (typeof node.x === "number" && typeof node.y === "number") {
      positions.set(node.id, { x: node.x, y: node.y });
    } else {
      const seed = stableSeed(node.id);
      const angle = ((index + (seed % 29) / 29) / count) * Math.PI * 2 - Math.PI / 2;
      const radius = 100 + (seed % 140);
      positions.set(node.id, { x: centerX + Math.cos(angle) * radius, y: centerY + Math.sin(angle) * radius });
    }
    velocity.set(node.id, { x: 0, y: 0 });
  });

  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const iterations = nodes.length > 55 ? 55 : 85;
  for (let iteration = 0; iteration < iterations; iteration += 1) {
    const cooling = 1 - iteration / iterations;
    for (let leftIndex = 0; leftIndex < nodes.length; leftIndex += 1) {
      const left = nodes[leftIndex];
      const leftPoint = positions.get(left.id);
      const leftVelocity = velocity.get(left.id);
      if (!leftPoint || !leftVelocity || pinned.has(left.id)) continue;
      for (let rightIndex = leftIndex + 1; rightIndex < nodes.length; rightIndex += 1) {
        const right = nodes[rightIndex];
        const rightPoint = positions.get(right.id);
        const rightVelocity = velocity.get(right.id);
        if (!rightPoint || !rightVelocity) continue;
        let dx = leftPoint.x - rightPoint.x;
        let dy = leftPoint.y - rightPoint.y;
        const distanceSquared = Math.max(64, dx * dx + dy * dy);
        const distance = Math.sqrt(distanceSquared);
        dx /= distance;
        dy /= distance;
        const sameCluster = (left.group || inferEntityType(left)) === (right.group || inferEntityType(right));
        const repulsion = (sameCluster ? 2200 : 3600) / distanceSquared;
        leftVelocity.x += dx * repulsion * cooling;
        leftVelocity.y += dy * repulsion * cooling;
        if (!pinned.has(right.id)) {
          rightVelocity.x -= dx * repulsion * cooling;
          rightVelocity.y -= dy * repulsion * cooling;
        }
        const collision = 74 - distance;
        if (collision > 0) {
          leftVelocity.x += dx * collision * 0.035;
          leftVelocity.y += dy * collision * 0.035;
          if (!pinned.has(right.id)) {
            rightVelocity.x -= dx * collision * 0.035;
            rightVelocity.y -= dy * collision * 0.035;
          }
        }
      }
    }

    edges.forEach((edge) => {
      const source = positions.get(edge.source);
      const target = positions.get(edge.target);
      const sourceVelocity = velocity.get(edge.source);
      const targetVelocity = velocity.get(edge.target);
      if (!source || !target || !sourceVelocity || !targetVelocity) return;
      const dx = target.x - source.x;
      const dy = target.y - source.y;
      const distance = Math.max(1, Math.sqrt(dx * dx + dy * dy));
      const desired = edge.verified ? 135 : edge.origin === "ai" ? 175 : 150;
      const force = (distance - desired) * 0.0019 * cooling * Math.max(0.7, edge.strength ?? 1);
      const fx = (dx / distance) * force;
      const fy = (dy / distance) * force;
      if (!pinned.has(edge.source)) { sourceVelocity.x += fx; sourceVelocity.y += fy; }
      if (!pinned.has(edge.target)) { targetVelocity.x -= fx; targetVelocity.y -= fy; }
    });

    nodes.forEach((node) => {
      if (pinned.has(node.id)) return;
      const point = positions.get(node.id);
      const currentVelocity = velocity.get(node.id);
      if (!point || !currentVelocity) return;
      const type = inferEntityType(node);
      const typeIndex = Math.max(0, ["user", "device", "agent", "application", "process", "file", "ip", "domain", "software", "vulnerability", "network", "policy", "alert", "incident", "ai", "action", "provider", "generic"].indexOf(type));
      const clusterAngle = (typeIndex / 18) * Math.PI * 2;
      const clusterX = centerX + Math.cos(clusterAngle) * 90;
      const clusterY = centerY + Math.sin(clusterAngle) * 55;
      currentVelocity.x += (clusterX - point.x) * 0.0009 * cooling;
      currentVelocity.y += (clusterY - point.y) * 0.0009 * cooling;
      currentVelocity.x *= 0.86;
      currentVelocity.y *= 0.86;
      point.x = Math.min(930, Math.max(70, point.x + currentVelocity.x * 18));
      point.y = Math.min(460, Math.max(60, point.y + currentVelocity.y * 18));
    });
  }

  return positions;
}

export function curvedEdgePath(source: { x: number; y: number }, target: { x: number; y: number }, edgeId: string) {
  const dx = target.x - source.x;
  const dy = target.y - source.y;
  const length = Math.max(1, Math.sqrt(dx * dx + dy * dy));
  const direction = stableSeed(edgeId) % 2 === 0 ? 1 : -1;
  const curve = Math.min(38, Math.max(10, length * 0.09)) * direction;
  const midpointX = (source.x + target.x) / 2 - (dy / length) * curve;
  const midpointY = (source.y + target.y) / 2 + (dx / length) * curve;
  return { path: `M ${source.x} ${source.y} Q ${midpointX} ${midpointY} ${target.x} ${target.y}`, labelX: midpointX, labelY: midpointY };
}

export function nodeShape(type: GraphEntityType, active: boolean, tone: GraphTone) {
  const stroke = toneStroke[tone];
  const width = active ? 4 : 2;
  const common = { fill: "var(--card)", stroke, strokeWidth: width };
  switch (type) {
    case "user":
      return <><circle r={active ? 37 : 31} {...common} /><circle r="12" cy="-7" fill={`color-mix(in srgb, ${stroke} 16%, var(--card))`} /><path d="M-18 20c2-11 9-17 18-17s16 6 18 17" fill="none" stroke={stroke} strokeWidth="2.5" /></>;
    case "device":
      return <><rect x={active ? -42 : -36} y={active ? -29 : -25} width={active ? 84 : 72} height={active ? 58 : 50} rx="9" {...common} /><path d="M-16 31h32M0 25v6" stroke={stroke} strokeWidth="2.4" /></>;
    case "agent":
      return <polygon points={active ? "0,-42 36,-21 36,21 0,42 -36,21 -36,-21" : "0,-35 30,-17 30,17 0,35 -30,17 -30,-17"} {...common} />;
    case "application":
      return <><rect x={active ? -38 : -32} y={active ? -38 : -32} width={active ? 76 : 64} height={active ? 76 : 64} rx="14" {...common} /><path d="M-17-10h34M-17 1h25M-17 12h18" stroke={stroke} strokeWidth="2.2" /></>;
    case "process":
      return <><rect x={active ? -41 : -35} y={active ? -28 : -24} width={active ? 82 : 70} height={active ? 56 : 48} rx="8" {...common} /><path d="M-21-8h16l8 8-8 8h-16M8 11h17" fill="none" stroke={stroke} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" /></>;
    case "file":
      return <path d={active ? "M-31-40h38l24 24v56h-62z M7-40v24h24" : "M-27-34h34l20 20v48h-54z M7-34v20h20"} fill="var(--card)" stroke={stroke} strokeWidth={width} strokeLinejoin="round" />;
    case "ip":
      return <><circle r={active ? 38 : 32} {...common} /><text textAnchor="middle" dominantBaseline="central" fill={stroke} fontSize={active ? 15 : 13} fontWeight="800">IP</text></>;
    case "domain":
      return <><circle r={active ? 38 : 32} {...common} /><path d="M-22 0h44M0-23c8 8 12 15 12 23S8 15 0 23M0-23c-8 8-12 15-12 23S-8 15 0 23" fill="none" stroke={stroke} strokeWidth="2" /></>;
    case "software":
      return <><rect x={active ? -39 : -33} y={active ? -34 : -29} width={active ? 78 : 66} height={active ? 68 : 58} rx="12" {...common} /><path d="M-17-11h34M-17 0h34M-17 11h22" stroke={stroke} strokeWidth="2.2" /></>;
    case "vulnerability":
      return <><path d={active ? "M0-42 38 28h-76z" : "M0-35 32 24h-64z"} fill="var(--card)" stroke={stroke} strokeWidth={width} strokeLinejoin="round" /><path d="M0-15v18M0 12v2" stroke={stroke} strokeWidth="3" strokeLinecap="round" /></>;
    case "network":
      return <><circle r={active ? 38 : 32} {...common} /><circle cx="0" cy="0" r="6" fill={stroke} /><circle cx="-17" cy="13" r="5" fill="var(--card)" stroke={stroke} strokeWidth="2" /><circle cx="18" cy="-12" r="5" fill="var(--card)" stroke={stroke} strokeWidth="2" /><path d="M-12 9-4 3M5-3l9-6" stroke={stroke} strokeWidth="2" /></>;
    case "policy":
      return <path d={active ? "M0-42 35-30v26c0 23-14 38-35 47-21-9-35-24-35-47v-26z" : "M0-35 29-25v22c0 19-12 31-29 39-17-8-29-20-29-39v-22z"} fill="var(--card)" stroke={stroke} strokeWidth={width} strokeLinejoin="round" />;
    case "alert":
      return <polygon points={active ? "0,-43 43,0 0,43 -43,0" : "0,-35 35,0 0,35 -35,0"} {...common} />;
    case "incident":
      return <><circle r={active ? 42 : 36} {...common} /><circle r={active ? 31 : 26} fill={`color-mix(in srgb, ${stroke} 8%, var(--card))`} stroke={stroke} strokeWidth="1.4" strokeDasharray="5 4" /><circle r="9" fill={stroke} /></>;
    case "ai":
      return <><path d="M-34 7C-24-29 13-40 37-15M34-5C26 25-5 40-31 18" fill="none" stroke={stroke} strokeWidth={active ? 5 : 3} strokeLinecap="round" /><path d="M-22 26 0 3 25-21" fill="none" stroke={stroke} strokeWidth="2.2" strokeDasharray="4 3" /><circle r="7" fill={stroke} /></>;
    case "action":
      return <><path d={active ? "M-42-23h39v-18L43 0-3 41V23h-39z" : "M-35-19h33v-15L36 0-2 34V19h-33z"} fill="var(--card)" stroke={stroke} strokeWidth={width} strokeLinejoin="round" /></>;
    case "provider":
      return <><path d={active ? "M-40-36h80v72h-80z" : "M-34-30h68v60h-68z"} {...common} /><path d="M-22-11h44M-22 1h44M-22 13h28" stroke={stroke} strokeWidth="2.2" /></>;
    default:
      return <rect x={active ? -38 : -32} y={active ? -31 : -26} width={active ? 76 : 64} height={active ? 62 : 52} rx="18" {...common} />;
  }
}

export function edgePattern(edge: GraphEdge) {
  if (edge.origin === "ai") return "3 5";
  if (edge.verified) return undefined;
  if (edge.origin === "rule" || edge.origin === "policy") return "8 4";
  return "5 4";
}
