"use client";

import {
  ChevronDown,
  Copy,
  Eye,
  EyeOff,
  Focus,
  Layers3,
  LocateFixed,
  Maximize2,
  Minimize2,
  Minus,
  Network,
  PanelTopOpen,
  Pin,
  Plus,
  Route,
  Search,
  ShieldCheck,
  Waypoints,
} from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

import { DataState } from "@/components/ui/data-state";
import {
  curvedEdgePath,
  edgePattern,
  forceLayout,
  inferEntityType,
  nodeShape,
  relationName,
  toneStroke,
  topologicalLevels,
} from "@/components/shared/graph-engine-geometry";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export type {
  GraphEdge,
  GraphEntityType,
  GraphEvidenceOrigin,
  GraphLayout,
  GraphNode,
  GraphTone,
} from "@/components/shared/graph-engine-types";
import type {
  EvidenceFilter,
  GraphEdge,
  GraphEntityType,
  GraphLayout,
  GraphNode,
  GraphTone,
} from "@/components/shared/graph-engine-types";

export function UnifiedGraphEngine({
  nodes,
  edges,
  title = "Evidence graph",
  description = "Explore authorized relationships, observations and evidence paths.",
  selectedId,
  onSelect,
  onOpenNode,
  onVisibleNodesChange,
  initialLayout = "radial",
  storageKey,
  className,
  detailsMode = "integrated",
}: {
  nodes: GraphNode[];
  edges: GraphEdge[];
  title?: string;
  description?: string;
  selectedId?: string;
  onSelect?: (node: GraphNode) => void;
  onOpenNode?: (node: GraphNode) => void;
  onVisibleNodesChange?: (nodeIds: string[]) => void;
  initialLayout?: GraphLayout;
  storageKey?: string;
  className?: string;
  detailsMode?: "integrated" | "external";
}) {
  const headingId = useId();
  const markerId = `${headingId.replaceAll(":", "")}-arrow`;
  const [query, setQuery] = useState("");
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [relationFilter, setRelationFilter] = useState("all");
  const [entityFilter, setEntityFilter] = useState<GraphEntityType | "all">("all");
  const [evidenceFilter, setEvidenceFilter] = useState<EvidenceFilter>("all");
  const [showLabels, setShowLabels] = useState(true);
  const [showEdges, setShowEdges] = useState(true);
  const [layout, setLayout] = useState<GraphLayout>(initialLayout);
  const [riskPathOnly, setRiskPathOnly] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [preferencesReady, setPreferencesReady] = useState(false);
  const [performanceMode, setPerformanceMode] = useState(nodes.length > 80);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [pinnedIds, setPinnedIds] = useState<Set<string>>(
    () => new Set(nodes.filter((node) => node.pinned).map((node) => node.id)),
  );
  const [localSelected, setLocalSelected] = useState(selectedId ?? nodes[0]?.id ?? "");
  const drag = useRef<{ pointerId: number; startX: number; startY: number; originX: number; originY: number } | null>(
    null,
  );
  const graphRef = useRef<HTMLElement | null>(null);

  const activeId = selectedId ?? localSelected;
  const rankedNodes = useMemo(
    () =>
      [...nodes].sort((left, right) => {
        const weight: Record<GraphTone, number> = { danger: 6, warning: 5, ai: 4, info: 3, success: 2, neutral: 1 };
        return (
          weight[right.tone ?? "neutral"] - weight[left.tone ?? "neutral"] || left.label.localeCompare(right.label)
        );
      }),
    [nodes],
  );
  const progressiveNodeIds = useMemo(() => {
    if (!performanceMode || nodes.length <= 80) return new Set(nodes.map((node) => node.id));
    const ids = new Set(rankedNodes.slice(0, 70).map((node) => node.id));
    ids.add(activeId);
    expandedIds.forEach((id) => ids.add(id));
    pinnedIds.forEach((id) => ids.add(id));
    edges.forEach((edge) => {
      if (ids.has(edge.source) && expandedIds.has(edge.source)) ids.add(edge.target);
      if (ids.has(edge.target) && expandedIds.has(edge.target)) ids.add(edge.source);
    });
    return ids;
  }, [activeId, edges, expandedIds, nodes, performanceMode, pinnedIds, rankedNodes]);
  const visibleNodes = useMemo(
    () =>
      nodes.filter(
        (node) => progressiveNodeIds.has(node.id) && (entityFilter === "all" || inferEntityType(node) === entityFilter),
      ),
    [entityFilter, nodes, progressiveNodeIds],
  );
  const visibleNodeIds = useMemo(() => new Set(visibleNodes.map((node) => node.id)), [visibleNodes]);
  const scopedEdges = useMemo(
    () =>
      edges.filter((edge) => {
        if (!visibleNodeIds.has(edge.source) || !visibleNodeIds.has(edge.target)) return false;
        if (relationFilter !== "all" && relationName(edge) !== relationFilter) return false;
        if (evidenceFilter === "verified" && !edge.verified) return false;
        if (evidenceFilter === "ai" && edge.origin !== "ai") return false;
        return true;
      }),
    [edges, evidenceFilter, relationFilter, visibleNodeIds],
  );
  const visibleEdges = useMemo(() => {
    if (!riskPathOnly) return scopedEdges;
    const elevated = new Set(
      visibleNodes
        .filter((node) => node.tone === "danger" || node.tone === "warning" || node.id === activeId)
        .map((node) => node.id),
    );
    let changed = true;
    while (changed) {
      changed = false;
      scopedEdges.forEach((edge) => {
        if (elevated.has(edge.source) || elevated.has(edge.target)) {
          if (!elevated.has(edge.source)) {
            elevated.add(edge.source);
            changed = true;
          }
          if (!elevated.has(edge.target)) {
            elevated.add(edge.target);
            changed = true;
          }
        }
      });
    }
    return scopedEdges.filter((edge) => elevated.has(edge.source) && elevated.has(edge.target));
  }, [activeId, riskPathOnly, scopedEdges, visibleNodes]);
  const renderedEdges = showEdges ? visibleEdges : [];

  const positions = useMemo(() => {
    const centerX = 500;
    const centerY = 260;
    const explicit =
      visibleNodes.length > 0 && visibleNodes.every((node) => typeof node.x === "number" && typeof node.y === "number");
    if (explicit) return new Map(visibleNodes.map((node) => [node.id, { x: node.x as number, y: node.y as number }]));
    if (layout === "force") return forceLayout(visibleNodes, visibleEdges);
    if (layout === "attack_path" || layout === "evidence_flow") {
      const levels = topologicalLevels(visibleNodes, visibleEdges);
      const maxLevel = Math.max(0, ...levels.values());
      const groups = new Map<number, GraphNode[]>();
      visibleNodes.forEach((node) =>
        groups.set(levels.get(node.id) ?? 0, [...(groups.get(levels.get(node.id) ?? 0) ?? []), node]),
      );
      return new Map(
        visibleNodes.map((node) => {
          const nodeLevel = levels.get(node.id) ?? 0;
          const peers = groups.get(nodeLevel) ?? [node];
          const index = peers.findIndex((peer) => peer.id === node.id);
          const x = maxLevel === 0 ? centerX : 90 + (nodeLevel / maxLevel) * 820;
          const y = peers.length === 1 ? centerY : 70 + (index / Math.max(1, peers.length - 1)) * 380;
          return [node.id, { x, y }];
        }),
      );
    }
    if (layout === "timeline") {
      const ordered = [...visibleNodes].sort(
        (a, b) =>
          String(a.observedAt ?? "").localeCompare(String(b.observedAt ?? "")) || a.label.localeCompare(b.label),
      );
      return new Map(
        ordered.map((node, index) => [
          node.id,
          {
            x: ordered.length === 1 ? centerX : 80 + (index / Math.max(1, ordered.length - 1)) * 840,
            y: centerY + ((index % 3) - 1) * 95,
          },
        ]),
      );
    }
    if (["hierarchical", "identity_access", "device_relationships", "configuration"].includes(layout)) {
      const groups = Array.from(new Set(visibleNodes.map((node) => node.group || inferEntityType(node))));
      const grouped = new Map(
        groups.map((group) => [group, visibleNodes.filter((node) => (node.group || inferEntityType(node)) === group)]),
      );
      return new Map(
        visibleNodes.map((node) => {
          const group = node.group || inferEntityType(node);
          const row = groups.indexOf(group);
          const peers = grouped.get(group) ?? [];
          const index = peers.findIndex((peer) => peer.id === node.id);
          return [
            node.id,
            {
              x: peers.length === 1 ? centerX : 100 + (index / Math.max(1, peers.length - 1)) * 800,
              y: 70 + row * Math.max(82, 370 / Math.max(1, groups.length - 1)),
            },
          ];
        }),
      );
    }
    const radius = Math.min(205, 110 + visibleNodes.length * 8);
    return new Map(
      visibleNodes.map((node, index) => {
        const angle = (index / Math.max(visibleNodes.length, 1)) * Math.PI * 2 - Math.PI / 2;
        return [node.id, { x: centerX + Math.cos(angle) * radius, y: centerY + Math.sin(angle) * radius }];
      }),
    );
  }, [layout, visibleEdges, visibleNodes]);

  const relationTypes = useMemo(() => Array.from(new Set(edges.map(relationName))).sort(), [edges]);
  const entityTypes = useMemo(() => Array.from(new Set(nodes.map(inferEntityType))).sort(), [nodes]);
  const relationNodeIds = useMemo(
    () => new Set(visibleEdges.flatMap((edge) => [edge.source, edge.target])),
    [visibleEdges],
  );
  const needle = query.trim().toLowerCase();
  const matched = useMemo(
    () =>
      new Set(
        visibleNodes
          .filter(
            (node) =>
              !needle ||
              `${node.label} ${node.subtitle ?? ""} ${node.group ?? ""} ${node.meta ?? ""} ${node.technicalId ?? ""}`
                .toLowerCase()
                .includes(needle),
          )
          .map((node) => node.id),
      ),
    [needle, visibleNodes],
  );
  const activeNode = nodes.find((node) => node.id === activeId) ?? visibleNodes[0];
  const activeEdges = activeNode
    ? visibleEdges.filter((edge) => edge.source === activeNode.id || edge.target === activeNode.id)
    : [];
  const activeRenderedEdges = showEdges ? activeEdges : [];
  const activeRelations = Array.from(new Set(activeRenderedEdges.map(relationName)));
  const hiddenCount = Math.max(0, nodes.length - visibleNodes.length);
  const semanticDetail = zoom < 0.82 ? "overview" : zoom < 1.22 ? "focus" : "forensic";
  const importantNodeIds = useMemo(() => {
    const ids = new Set([activeId]);
    visibleEdges.forEach((edge) => {
      if (edge.source === activeId) ids.add(edge.target);
      if (edge.target === activeId) ids.add(edge.source);
    });
    visibleNodes.filter((node) => node.tone === "danger").forEach((node) => ids.add(node.id));
    return ids;
  }, [activeId, visibleEdges, visibleNodes]);

  function select(node: GraphNode) {
    setLocalSelected(node.id);
    onSelect?.(node);
  }
  function resetView() {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }
  function beginPan(event: ReactPointerEvent<HTMLDivElement>) {
    const target = event.target as Element;
    if (
      target.closest(".unified-graph-node") ||
      target.closest("button") ||
      target.closest("input") ||
      target.closest("select")
    )
      return;
    drag.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: pan.x,
      originY: pan.y,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.dataset.dragging = "true";
  }
  function movePan(event: ReactPointerEvent<HTMLDivElement>) {
    if (!drag.current || drag.current.pointerId !== event.pointerId) return;
    setPan({
      x: drag.current.originX + event.clientX - drag.current.startX,
      y: drag.current.originY + event.clientY - drag.current.startY,
    });
  }
  function endPan(event: ReactPointerEvent<HTMLDivElement>) {
    if (!drag.current || drag.current.pointerId !== event.pointerId) return;
    drag.current = null;
    event.currentTarget.dataset.dragging = "false";
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  }
  async function toggleFullscreen() {
    const element = graphRef.current;
    if (!element) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await element.requestFullscreen();
    } catch {
      setFullscreen(false);
    }
  }
  function togglePinned() {
    if (!activeNode) return;
    setPinnedIds((current) => {
      const next = new Set(current);
      if (next.has(activeNode.id)) next.delete(activeNode.id);
      else next.add(activeNode.id);
      return next;
    });
  }
  function expandNeighbors() {
    if (!activeNode) return;
    setExpandedIds((current) => new Set(current).add(activeNode.id));
  }
  async function copyIdentifier() {
    const value = activeNode?.technicalId ?? activeNode?.id;
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      /* Clipboard permission is optional. */
    }
  }

  useEffect(() => {
    const onFullscreenChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);
  useEffect(() => {
    const key = storageKey ?? `insideer-eye.graph.${title}`;
    setPreferencesReady(false);
    try {
      const stored = window.localStorage.getItem(key);
      if (stored) {
        const parsed = JSON.parse(stored) as {
          layout?: GraphLayout;
          relationFilter?: string;
          entityFilter?: GraphEntityType | "all";
          evidenceFilter?: EvidenceFilter;
          showLabels?: boolean;
          showEdges?: boolean;
          zoom?: number;
          pan?: { x: number; y: number };
          selected?: string;
        };
        if (parsed.layout) setLayout(parsed.layout);
        if (parsed.relationFilter) setRelationFilter(parsed.relationFilter);
        if (parsed.entityFilter) setEntityFilter(parsed.entityFilter);
        if (parsed.evidenceFilter) setEvidenceFilter(parsed.evidenceFilter);
        if (typeof parsed.showLabels === "boolean") setShowLabels(parsed.showLabels);
        if (typeof parsed.showEdges === "boolean") setShowEdges(parsed.showEdges);
        if (typeof parsed.zoom === "number") setZoom(parsed.zoom);
        if (parsed.pan) setPan(parsed.pan);
        if (parsed.selected && nodes.some((node) => node.id === parsed.selected)) setLocalSelected(parsed.selected);
        if (Array.isArray((parsed as { pinned?: string[] }).pinned))
          setPinnedIds(new Set((parsed as { pinned?: string[] }).pinned));
      }
    } catch {
      /* Preferences are optional. */
    }
    setPreferencesReady(true);
  }, [nodes, storageKey, title]);
  useEffect(() => {
    if (!preferencesReady) return;
    try {
      window.localStorage.setItem(
        storageKey ?? `insideer-eye.graph.${title}`,
        JSON.stringify({
          layout,
          relationFilter,
          entityFilter,
          evidenceFilter,
          showLabels,
          showEdges,
          zoom,
          pan,
          selected: activeId,
          pinned: Array.from(pinnedIds),
        }),
      );
    } catch {
      /* Storage may be unavailable. */
    }
  }, [
    activeId,
    entityFilter,
    evidenceFilter,
    layout,
    pan,
    pinnedIds,
    preferencesReady,
    relationFilter,
    showEdges,
    showLabels,
    storageKey,
    title,
    zoom,
  ]);
  useEffect(() => {
    onVisibleNodesChange?.(visibleNodes.map((node) => node.id));
  }, [onVisibleNodesChange, visibleNodes]);

  return (
    <section
      ref={graphRef}
      className={cn("unified-graph ie-security-graph", fullscreen && "is-fullscreen", className)}
      aria-labelledby={headingId}
    >
      <header className="unified-graph-header">
        <div className="min-w-0">
          <p className="eyebrow">
            <Waypoints /> Signature security graph
          </p>
          <h2 id={headingId}>{title}</h2>
          <p>{description}</p>
          <span className="ie-graph-count">
            {visibleNodes.length} visible nodes · {showEdges ? visibleEdges.length : 0} relationships · {semanticDetail}{" "}
            detail{hiddenCount ? ` · ${hiddenCount} hidden in performance mode` : ""}
          </span>
        </div>
        {nodes.length ? (
          <div className="unified-graph-tools">
            <div className="relative min-w-0 flex-1 sm:w-56 sm:flex-none">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                aria-label="Search graph nodes"
                className="pl-9"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Find entity or identifier…"
              />
            </div>
            <details className="ie-graph-filter-menu">
              <summary>
                <Layers3 /> Filters <ChevronDown />
              </summary>
              <div>
                <label>
                  Relationship
                  <select value={relationFilter} onChange={(event) => setRelationFilter(event.target.value)}>
                    <option value="all">All relationships</option>
                    {relationTypes.map((relation) => (
                      <option key={relation} value={relation}>
                        {relation}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Entity type
                  <select
                    value={entityFilter}
                    onChange={(event) => setEntityFilter(event.target.value as GraphEntityType | "all")}
                  >
                    <option value="all">All entity types</option>
                    {entityTypes.map((type) => (
                      <option key={type} value={type}>
                        {type.replaceAll("_", " ")}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Evidence
                  <select
                    value={evidenceFilter}
                    onChange={(event) => setEvidenceFilter(event.target.value as EvidenceFilter)}
                  >
                    <option value="all">All evidence</option>
                    <option value="verified">Verified only</option>
                    <option value="ai">Inferred only</option>
                  </select>
                </label>
                <label className="ie-graph-check">
                  <input
                    type="checkbox"
                    checked={performanceMode}
                    onChange={(event) => setPerformanceMode(event.target.checked)}
                  />{" "}
                  Performance mode
                </label>
              </div>
            </details>
            <select
              aria-label="Graph layout"
              className="ie-graph-filter"
              value={layout}
              onChange={(event) => {
                setLayout(event.target.value as GraphLayout);
                resetView();
              }}
            >
              <option value="force">Force</option>
              <option value="radial">Radial</option>
              <option value="hierarchical">Hierarchical</option>
              <option value="attack_path">Attack path</option>
              <option value="timeline">Timeline</option>
              <option value="identity_access">Identity access</option>
              <option value="device_relationships">Device relationships</option>
              <option value="evidence_flow">Evidence flow</option>
              <option value="configuration">Configuration</option>
            </select>
            <Button
              aria-label="Show only elevated risk path"
              aria-pressed={riskPathOnly}
              size="icon-sm"
              variant={riskPathOnly ? "primary" : "outline"}
              onClick={() => setRiskPathOnly((value) => !value)}
            >
              <Route />
            </Button>
            <Button
              aria-label={showEdges ? "Hide graph relationships" : "Show graph relationships"}
              aria-pressed={showEdges}
              size="icon-sm"
              variant="outline"
              onClick={() => setShowEdges((value) => !value)}
            >
              <Network />
            </Button>
            <Button
              aria-label={showLabels ? "Hide graph labels" : "Show graph labels"}
              aria-pressed={showLabels}
              size="icon-sm"
              variant="outline"
              onClick={() => setShowLabels((value) => !value)}
            >
              {showLabels ? <Eye /> : <EyeOff />}
            </Button>
            <Button
              aria-label="Zoom out"
              size="icon-sm"
              variant="outline"
              onClick={() => setZoom((value) => Math.max(0.58, Number((value - 0.12).toFixed(2))))}
            >
              <Minus />
            </Button>
            <Button aria-label="Fit graph to view" size="icon-sm" variant="outline" onClick={resetView}>
              <LocateFixed />
            </Button>
            <Button
              aria-label="Zoom in"
              size="icon-sm"
              variant="outline"
              onClick={() => setZoom((value) => Math.min(1.8, Number((value + 0.12).toFixed(2))))}
            >
              <Plus />
            </Button>
            <Button
              aria-label={fullscreen ? "Exit graph fullscreen" : "Open graph fullscreen"}
              size="icon-sm"
              variant="outline"
              onClick={() => void toggleFullscreen()}
            >
              {fullscreen ? <Minimize2 /> : <Maximize2 />}
            </Button>
          </div>
        ) : null}
      </header>

      {nodes.length === 0 ? (
        <div className="ie-graph-empty">
          <DataState
            compact
            state="observed-zero"
            title="0 connected entities"
            description="The current provider returned zero relationship evidence for this view."
          />
        </div>
      ) : (
        <>
          <div
            className="unified-graph-viewport"
            data-dragging="false"
            tabIndex={0}
            aria-label="Interactive evidence graph. Drag to pan, use controls to filter and zoom, or use the accessible entity list."
            onPointerDown={beginPan}
            onPointerMove={movePan}
            onPointerUp={endPan}
            onPointerCancel={endPan}
          >
            <span className="ie-graph-observation-field" aria-hidden="true">
              <Focus />
              <Network />
            </span>
            <svg
              viewBox="0 0 1000 520"
              role="img"
              aria-label={`${visibleNodes.length} nodes and ${renderedEdges.length} visible relationships`}
              style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
            >
              <defs>
                <marker id={markerId} markerHeight="7" markerWidth="7" orient="auto" refX="5" refY="3.5">
                  <path d="M0,0 L7,3.5 L0,7 z" fill="context-stroke" />
                </marker>
              </defs>
              {renderedEdges.map((edge) => {
                const source = positions.get(edge.source);
                const target = positions.get(edge.target);
                if (!source || !target) return null;
                const dimmed = needle && (!matched.has(edge.source) || !matched.has(edge.target));
                const curve = curvedEdgePath(source, target, edge.id);
                return (
                  <g
                    key={edge.id}
                    className={cn("ie-graph-edge", edge.origin && `is-${edge.origin}`, edge.verified && "is-verified")}
                    opacity={dimmed ? 0.1 : 0.8}
                  >
                    <path
                      d={curve.path}
                      fill="none"
                      stroke={toneStroke[edge.tone ?? "neutral"]}
                      strokeWidth={Math.max(1.4, edge.strength ?? 2)}
                      strokeDasharray={edgePattern(edge)}
                      markerEnd={`url(#${markerId})`}
                    />
                    {showLabels &&
                    semanticDetail === "forensic" &&
                    edge.label &&
                    (edge.source === activeId || edge.target === activeId) ? (
                      <text
                        x={curve.labelX}
                        y={curve.labelY - 7}
                        textAnchor="middle"
                        className="unified-graph-edge-label"
                      >
                        {edge.label}
                      </text>
                    ) : null}
                  </g>
                );
              })}
              {visibleNodes.map((node) => {
                const point = positions.get(node.id);
                if (!point) return null;
                const relationDimmed = relationFilter !== "all" && !relationNodeIds.has(node.id);
                const searchDimmed = needle && !matched.has(node.id);
                const active = activeId === node.id;
                const type = inferEntityType(node);
                const labelVisible = showLabels && (semanticDetail === "forensic" || importantNodeIds.has(node.id));
                return (
                  <g
                    key={node.id}
                    transform={`translate(${point.x} ${point.y})`}
                    className={cn("unified-graph-node", `is-${type}`, active && "is-active")}
                    opacity={relationDimmed || searchDimmed ? 0.14 : 1}
                    onClick={() => select(node)}
                    onDoubleClick={() => {
                      select(node);
                      onOpenNode?.(node);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        select(node);
                        onOpenNode?.(node);
                      } else if (event.key === " ") {
                        event.preventDefault();
                        select(node);
                      }
                    }}
                    role="button"
                    tabIndex={0}
                    aria-label={`${node.label}. ${type}. ${node.subtitle ?? node.group ?? "Connected entity"}`}
                    aria-pressed={active}
                  >
                    {nodeShape(type, active, node.tone ?? "neutral")}
                    {node.pinned || pinnedIds.has(node.id) ? (
                      <circle className="ie-graph-pin" cx="28" cy="-28" r="5" />
                    ) : null}
                    {labelVisible ? (
                      <text y="57" textAnchor="middle" className="unified-graph-node-label">
                        {node.label.length > 22 ? `${node.label.slice(0, 20)}…` : node.label}
                      </text>
                    ) : null}
                    {labelVisible && semanticDetail === "forensic" && node.subtitle ? (
                      <text y="73" textAnchor="middle" className="unified-graph-node-subtitle">
                        {node.subtitle.length > 26 ? `${node.subtitle.slice(0, 24)}…` : node.subtitle}
                      </text>
                    ) : null}
                  </g>
                );
              })}
            </svg>
            <span className="ie-graph-pan-hint" aria-hidden="true">
              Drag to explore · {Math.round(zoom * 100)}% · {layout.replaceAll("_", " ")}
            </span>
            <svg className="ie-graph-minimap" viewBox="0 0 1000 520" aria-hidden="true">
              {renderedEdges.map((edge) => {
                const source = positions.get(edge.source);
                const target = positions.get(edge.target);
                return source && target ? (
                  <line key={edge.id} x1={source.x} y1={source.y} x2={target.x} y2={target.y} />
                ) : null;
              })}
              {visibleNodes.map((node) => {
                const point = positions.get(node.id);
                return point ? (
                  <circle key={node.id} cx={point.x} cy={point.y} r={activeId === node.id ? 13 : 8} data-tone={node.tone ?? "neutral"} />
                ) : null;
              })}
            </svg>
          </div>

          {detailsMode === "integrated" ? (
            <div className="ie-graph-context">
              <div className="ie-graph-inspector" aria-live="polite">
                <div className="ie-graph-inspector-heading">
                  <span className="unified-graph-tone" data-tone={activeNode?.tone ?? "neutral"} />
                  <div>
                    <small>Selected {activeNode ? inferEntityType(activeNode) : "entity"}</small>
                    <strong>{activeNode?.label ?? "None"}</strong>
                    <p>{activeNode?.subtitle ?? activeNode?.group ?? "Connected entity"}</p>
                  </div>
                </div>
                <dl>
                  <div><dt>Relationships</dt><dd>{activeRenderedEdges.length}</dd></div>
                  <div><dt>Types</dt><dd>{activeRelations.length ? activeRelations.join(", ") : "None in view"}</dd></div>
                  {activeNode?.source ? (
                    <div>
                      <dt>Source</dt>
                      <dd>{activeNode.source}</dd>
                    </div>
                  ) : null}
                  {activeNode?.observedAt ? (
                    <div>
                      <dt>Observed</dt>
                      <dd>{activeNode.observedAt}</dd>
                    </div>
                  ) : null}
                  {activeNode?.meta ? (
                    <div>
                      <dt>Context</dt>
                      <dd>{activeNode.meta}</dd>
                    </div>
                  ) : null}
                </dl>
                <div className="ie-graph-inspector-actions">
                  {activeNode && onOpenNode ? (
                    <Button size="sm" variant="outline" onClick={() => onOpenNode(activeNode)}>
                      <PanelTopOpen /> Open in investigation
                    </Button>
                  ) : null}
                  {performanceMode && hiddenCount ? (
                    <Button size="sm" variant="ghost" onClick={expandNeighbors}>
                      <Waypoints /> Expand neighbors
                    </Button>
                  ) : null}
                  <Button
                    aria-pressed={activeNode ? pinnedIds.has(activeNode.id) : false}
                    size="sm"
                    variant="ghost"
                    onClick={togglePinned}
                  >
                    <Pin /> {activeNode && pinnedIds.has(activeNode.id) ? "Unpin entity" : "Pin entity"}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => void copyIdentifier()}>
                    <Copy /> Copy identifier
                  </Button>
                </div>
              </div>

              <div className="unified-graph-list" aria-label="Accessible graph entity list">
                <ul>
                  {visibleNodes.map((node) => (
                    <li key={node.id}>
                      <button
                        type="button"
                        className={cn("unified-graph-list-item", activeId === node.id && "is-active")}
                        onClick={() => select(node)}
                      >
                        <span className="unified-graph-tone" data-tone={node.tone ?? "neutral"} />
                        <span>
                          <strong>{node.label}</strong>
                          <small>
                            {inferEntityType(node)} · {node.subtitle ?? node.group ?? "Connected entity"}
                          </small>
                        </span>
                        {node.meta ? <em>{node.meta}</em> : null}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ) : (
            <p className="sr-only" aria-live="polite">
              {activeNode
                ? `${activeNode.label} selected. ${activeRenderedEdges.length} visible relationship${activeRenderedEdges.length === 1 ? "" : "s"}. Details are available in the relationship investigation panel.`
                : "No graph entity selected."}
            </p>
          )}
        </>
      )}
    </section>
  );
}
