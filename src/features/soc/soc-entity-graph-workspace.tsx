"use client";

import { AlertTriangle, Expand, Focus, Network, Route, ShieldCheck, Target, Waypoints } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { DecisionStrip, TruthBar } from "@/components/experience/security-truth";
import { PageContainer } from "@/components/layout/page-container";
import { ElasticWorkspace } from "@/components/layout/elastic-workspace";
import { UnifiedGraphEngine } from "@/components/shared/unified-graph-engine";
import { StatusLabel } from "@/components/ui/badge";
import { DataState } from "@/components/ui/data-state";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { criticalityLabel, mapEntityGraph } from "@/features/soc/entity-graph-mapping";
import { EntityGraphContextRail } from "@/features/soc/entity-graph-context-rail";
import { focusEntityGraph, type EntityGraphScope } from "@/features/soc/entity-graph-focus";
import { SocEntityCriticalityEditor } from "@/features/soc/soc-entity-criticality-editor";
import { formatUtcDateTime } from "@/lib/format";
import type { SocAttackPath, SocEntityGraph, SocEntityGraphNode } from "@/types/soc";

function pathTone(path: SocAttackPath) {
  return path.kind === "observed_chain" ? ("danger" as const) : ("warning" as const);
}

function pathTitle(path: SocAttackPath, nodeById: Map<string, SocEntityGraphNode>) {
  return `${nodeById.get(path.sourceNodeId)?.label ?? path.sourceNodeId} → ${nodeById.get(path.targetNodeId)?.label ?? path.targetNodeId}`;
}

export function SocEntityGraphWorkspace({
  graph,
  canManageCriticality,
}: {
  graph: SocEntityGraph;
  canManageCriticality: boolean;
}) {
  const initialNodeId = useMemo(
    () => [...graph.nodes].sort((left, right) => right.riskScore - left.riskScore)[0]?.id ?? "",
    [graph.nodes],
  );
  const [selectedNodeId, setSelectedNodeId] = useState(initialNodeId);
  const [selectedPathId, setSelectedPathId] = useState("");
  const [selectedEdgeId, setSelectedEdgeId] = useState("");
  const [scope, setScope] = useState<EntityGraphScope>("focus");
  const nodeById = useMemo(() => new Map(graph.nodes.map((node) => [node.id, node])), [graph.nodes]);
  const selectedNode = nodeById.get(selectedNodeId);
  const selectedPath = graph.attackPaths.find((path) => path.id === selectedPathId);
  const visibleGraph = useMemo(() => {
    if (!selectedPath) return focusEntityGraph(graph, selectedNodeId, scope);
    const keepNodes = new Set(selectedPath.nodeIds);
    const keepEdges = new Set(selectedPath.edgeIds);
    return {
      ...graph,
      nodes: graph.nodes.filter((node) => keepNodes.has(node.id)),
      edges: graph.edges.filter((edge) => keepEdges.has(edge.id)),
    };
  }, [graph, scope, selectedNodeId, selectedPath]);
  const mapped = useMemo(() => mapEntityGraph(visibleGraph), [visibleGraph]);
  const verifiedEdges = graph.edges.filter((edge) => edge.verified).length;

  return (
    <PageContainer className="pb-14">
      <header className="soc-compact-header entity-graph-header">
        <div>
          <p className="soc-compact-eyebrow">SOC · Entity & Exposure Graph</p>
          <div className="flex flex-wrap items-center gap-3">
            <h1>Entity graph</h1>
            <StatusLabel tone="info">Evidence-scoped</StatusLabel>
          </div>
          <p>
            User, device, process, file, IP/domain, software and vulnerability relationships. Business criticality
            remains separate from risk.
          </p>
        </div>
        <div className="soc-header-kpis">
          <span>
            <b>{graph.summary.entities}</b> entities
          </span>
          <span>
            <b>{graph.summary.explicitCriticalAssets}</b> critical assets
          </span>
          <span>
            <b>{graph.attackPaths.length}</b> paths
          </span>
        </div>
      </header>

      <TruthBar
        label="Relationship graph truth"
        items={[
          { label: "Evidence window", value: `${graph.windowHours} hours`, state: "info" },
          {
            label: "Relationships",
            value: graph.summary.relationships,
            state: graph.summary.relationships ? "verified" : "unavailable",
          },
          {
            label: "Verified edges",
            value: `${verifiedEdges}/${graph.edges.length}`,
            state: verifiedEdges === graph.edges.length ? "verified" : "warning",
          },
          {
            label: "Graph boundary",
            value: graph.summary.truncated ? "Truncated" : "Within bound",
            state: graph.summary.truncated ? "warning" : "verified",
          },
          {
            label: "Criticality",
            value: `${graph.summary.explicitCriticalAssets} explicit`,
            state: graph.summary.explicitCriticalAssets ? "info" : "unavailable",
          },
          { label: "Generated", value: formatUtcDateTime(graph.generatedAt), state: "info" },
        ]}
      />

      <DecisionStrip
        label="Relationship decision"
        title={
          selectedPath
            ? pathTitle(selectedPath, nodeById)
            : selectedNode
              ? `Investigate ${selectedNode.label}`
              : "Select an evidence-backed entity"
        }
        description={
          selectedPath?.summary ??
          (selectedNode
            ? `${selectedNode.evidenceCount} evidence reference(s) · ${selectedNode.source}. Select a relationship to inspect why the edge exists.`
            : "The bounded graph contains no selectable entity in this evidence window.")
        }
        tone={
          selectedPath?.kind === "observed_chain" || (selectedNode?.riskScore ?? 0) >= 85
            ? "danger"
            : selectedNode
              ? "info"
              : "unavailable"
        }
      />

      <section className="entity-graph-toolbar" aria-label="Entity graph scope">
        <div className="entity-graph-window-switch">
          {[6, 24, 72, 168].map((hours) => (
            <Link
              className={cn(graph.windowHours === hours && "is-active")}
              href={`/soc/entity-graph?windowHours=${hours}`}
              key={hours}
            >
              {hours === 168 ? "7d" : `${hours}h`}
            </Link>
          ))}
        </div>
        <div className="entity-graph-scope-control" role="group" aria-label="Visible graph boundary">
          <button aria-pressed={scope === "focus"} onClick={() => setScope("focus")} type="button">
            <Focus /> Focus
          </button>
          <button aria-pressed={scope === "expanded"} onClick={() => setScope("expanded")} type="button">
            <Expand /> Expand
          </button>
          <button aria-pressed={scope === "all"} onClick={() => setScope("all")} type="button">
            <Network /> Bounded all
          </button>
        </div>
        <div className="entity-graph-legend">
          <span>
            <i data-kind="risk" /> Node color = security risk
          </span>
          <span>
            <i data-kind="criticality" /> Criticality = explicit business tier
          </span>
          <span>
            <i data-kind="exposure" /> Dashed/provider edge = inventory or exposure evidence
          </span>
        </div>
      </section>

      <div className="entity-graph-kpi-grid">
        <article>
          <Network />
          <span>Relationships</span>
          <strong>{graph.summary.relationships}</strong>
        </article>
        <article>
          <AlertTriangle />
          <span>Elevated risk</span>
          <strong>{graph.summary.elevatedRiskEntities}</strong>
        </article>
        <article>
          <Route />
          <span>Observed paths</span>
          <strong>{graph.summary.observedAttackPaths}</strong>
        </article>
        <article>
          <Target />
          <span>Exposure candidates</span>
          <strong>{graph.summary.exposureCandidates}</strong>
        </article>
      </div>

      <ElasticWorkspace
        ariaLabel="Entity graph investigation and selected entity context"
        className="entity-graph-layout entity-graph-investigation-layout"
        variant="investigation"
      >
        <main className="entity-graph-canvas">
          {!selectedPath ? (
            <div className="entity-graph-boundary-note">
              <strong>{visibleGraph.nodes.length} rendered</strong>
              <span>
                {Math.max(0, graph.nodes.length - visibleGraph.nodes.length)} available by expansion or filter
              </span>
              <small>
                {scope === "focus"
                  ? "Verified one-hop neighborhood"
                  : scope === "expanded"
                    ? "Verified two-hop neighborhood"
                    : "Bounded graph scope"}
              </small>
            </div>
          ) : null}
          {selectedPath ? (
            <div className="entity-path-focus-banner">
              <div>
                <Route />
                <span>
                  <strong>Focused path</strong>
                  <small>{pathTitle(selectedPath, nodeById)}</small>
                </span>
              </div>
              <Button onClick={() => setSelectedPathId("")} size="sm" variant="outline">
                Show full graph
              </Button>
            </div>
          ) : null}
          <UnifiedGraphEngine
            className={cn("entity-graph-focused-engine", visibleGraph.nodes.length <= 6 && "is-compact-scope")}
            description="Relationships are derived from normalized endpoint evidence, software inventory and provider-backed exposure applicability. Layout does not create relationships."
            detailsMode="external"
            edges={mapped.edges}
            initialLayout="device_relationships"
            nodes={mapped.nodes}
            onSelect={(node) => {
              setSelectedNodeId(node.id);
              setSelectedEdgeId("");
              if (scope === "all") setScope("expanded");
            }}
            selectedId={
              selectedNodeId && visibleGraph.nodes.some((node) => node.id === selectedNodeId)
                ? selectedNodeId
                : visibleGraph.nodes[0]?.id
            }
            storageKey="insideer-eye.entity-exposure-graph"
            title="Entity & exposure evidence graph"
          />
        </main>

        <div className="entity-graph-side-panel">
          <EntityGraphContextRail
            edges={graph.edges}
            node={selectedNode}
            nodeById={nodeById}
            onSelectEdge={setSelectedEdgeId}
            selectedEdgeId={selectedEdgeId}
            windowHours={graph.windowHours}
          />
          <section>
            <SocEntityCriticalityEditor canManage={canManageCriticality} node={selectedNode} />
          </section>
        </div>
      </ElasticWorkspace>

      <section className="entity-attack-paths">
        <div className="entity-graph-panel-title">
          <span>
            <Waypoints /> Attack paths
          </span>
          <StatusLabel tone={graph.attackPaths.length ? "warning" : "success"}>
            {graph.attackPaths.length ? "Review evidence" : "No bounded path"}
          </StatusLabel>
        </div>
        <p className="entity-path-disclaimer">
          Observed chains use endpoint relationships. Exposure candidates may contain CVE/software applicability and are
          never presented as proof that exploitation occurred.
        </p>
        {graph.summary.explicitCriticalAssets === 0 ? (
          <div className="entity-graph-empty-panel">
            <ShieldCheck /> No Tier 0/Tier 1 assets are explicitly classified yet. Attack-path targeting stays disabled
            rather than guessing business criticality.
          </div>
        ) : null}
        <div className="entity-path-list">
          {graph.attackPaths.map((path) => (
            <button
              className={cn("entity-path-row", selectedPathId === path.id && "is-active")}
              key={path.id}
              onClick={() => {
                setSelectedPathId(path.id);
                setSelectedNodeId(path.sourceNodeId);
              }}
              type="button"
            >
              <StatusLabel tone={pathTone(path)}>
                {path.kind === "observed_chain" ? "Observed" : "Exposure candidate"}
              </StatusLabel>
              <span>
                <strong>{pathTitle(path, nodeById)}</strong>
                <small>{path.summary}</small>
              </span>
              <span className="entity-path-score">
                <b>{path.score}</b>
                <small>{path.confidence}% confidence</small>
              </span>
            </button>
          ))}
          {!graph.attackPaths.length && graph.summary.explicitCriticalAssets > 0 ? (
            <div className="entity-graph-empty-panel">
              <DataState
                compact
                state="observed-zero"
                title="0 critical attack paths"
                description="No elevated-risk entity is connected to an explicitly critical asset within the selected evidence window."
              />
            </div>
          ) : null}
        </div>
      </section>
    </PageContainer>
  );
}
