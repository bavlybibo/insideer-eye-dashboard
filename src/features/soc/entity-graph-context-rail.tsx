"use client";

import { ArrowRight, ChevronDown, CircleDot, FileSearch, Network, Route } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type KeyboardEvent } from "react";

import { ContextRail, EvidenceProvenance, ForensicDepth } from "@/components/experience/security-truth";
import { StatusLabel } from "@/components/ui/badge";
import { DataState } from "@/components/ui/data-state";
import { criticalityLabel } from "@/features/soc/entity-graph-mapping";
import { cn } from "@/lib/utils";
import type { SocEntityGraphEdge, SocEntityGraphNode } from "@/types/soc";

function entityHref(node: SocEntityGraphNode, windowHours: number) {
  const rawId = node.id.includes(":") ? node.id.slice(node.id.indexOf(":") + 1) : node.id;
  const origin = encodeURIComponent(`/soc/entity-graph?windowHours=${windowHours}`);
  if (node.entityType === "device") return `/devices/${encodeURIComponent(rawId)}?origin=${origin}`;
  if (node.entityType === "user") return `/users/${encodeURIComponent(rawId)}?origin=${origin}`;
  if (node.entityType === "application") return `/applications/${encodeURIComponent(rawId)}?origin=${origin}`;
  return `/soc/hunting?entity=${encodeURIComponent(node.id)}&windowHours=${windowHours}&origin=${origin}`;
}

export function EntityGraphContextRail({
  node,
  edges,
  nodeById,
  selectedEdgeId,
  onSelectEdge,
  windowHours,
}: {
  node?: SocEntityGraphNode;
  edges: SocEntityGraphEdge[];
  nodeById: Map<string, SocEntityGraphNode>;
  selectedEdgeId: string;
  onSelectEdge: (id: string) => void;
  windowHours: number;
}) {
  const pageSize = 12;
  const [relationLimit, setRelationLimit] = useState(pageSize);
  const relations = node ? edges.filter((edge) => edge.source === node.id || edge.target === node.id) : [];
  const selectedEdge = relations.find((edge) => edge.id === selectedEdgeId) ?? relations[0];
  const visibleRelations = relations.slice(0, relationLimit);

  useEffect(() => {
    setRelationLimit(pageSize);
  }, [node?.id]);

  function move(event: KeyboardEvent<HTMLDivElement>) {
    if (!relations.length || !["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const current = Math.max(
      0,
      relations.findIndex((edge) => edge.id === selectedEdge?.id),
    );
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? relations.length - 1
          : event.key === "ArrowDown"
            ? Math.min(relations.length - 1, current + 1)
            : Math.max(0, current - 1);
    onSelectEdge(relations[next]?.id ?? "");
  }

  return (
    <ContextRail
      className="entity-relationship-rail"
      eyebrow="Relationship investigation"
      title={node?.label ?? "No focus entity"}
    >
      {node ? (
        <>
          <section className="entity-context-identity">
            <div>
              <StatusLabel tone={node.riskScore >= 85 ? "danger" : node.riskScore >= 70 ? "warning" : "info"}>
                Risk {node.riskScore}
              </StatusLabel>
              <StatusLabel tone="neutral">{criticalityLabel(node)}</StatusLabel>
            </div>
            <dl>
              <div>
                <dt>Type</dt>
                <dd>{node.entityType}</dd>
              </div>
              <div>
                <dt>Evidence</dt>
                <dd>{node.evidenceCount} reference(s)</dd>
              </div>
              <div>
                <dt>Source</dt>
                <dd>{node.source}</dd>
              </div>
              <div>
                <dt>Observed</dt>
                <dd>{node.observedAt ?? "Unavailable"}</dd>
              </div>
            </dl>
            <Link className="entity-context-pivot" href={entityHref(node, windowHours)}>
              Open source context <ArrowRight />
            </Link>
          </section>

          <section>
            <header className="entity-context-section-title">
              <span>
                <Network /> Relationships
              </span>
              <b>{relations.length}</b>
            </header>
            <div className="entity-edge-list" onKeyDown={move} aria-label="Evidence-backed relationships">
              {visibleRelations.map((edge) => {
                const peerId = edge.source === node.id ? edge.target : edge.source;
                return (
                  <button
                    className={cn(edge.id === selectedEdge?.id && "is-active")}
                    key={edge.id}
                    onClick={() => onSelectEdge(edge.id)}
                    type="button"
                  >
                    <CircleDot />
                    <span>
                      <strong>{edge.relation.replaceAll("_", " ")}</strong>
                      <small>{nodeById.get(peerId)?.label ?? peerId}</small>
                    </span>
                    <StatusLabel tone={edge.verified ? "success" : "warning"}>
                      {edge.verified ? "Verified" : "Unverified"}
                    </StatusLabel>
                  </button>
                );
              })}
              {!relations.length ? (
                <DataState
                  compact
                  state="observed-zero"
                  title="0 relationships"
                  description="This bounded graph contains no edge for the selected entity."
                />
              ) : null}
              {visibleRelations.length < relations.length ? (
                <button
                  className="entity-edge-list-more"
                  onClick={() => setRelationLimit((value) => Math.min(relations.length, value + pageSize))}
                  type="button"
                >
                  <ChevronDown /> Show {Math.min(pageSize, relations.length - visibleRelations.length)} more
                </button>
              ) : null}
            </div>
          </section>

          {selectedEdge ? (
            <section className="entity-edge-evidence" data-testid="entity-edge-provenance">
              <header className="entity-context-section-title">
                <span>
                  <Route /> Edge reason
                </span>
                <StatusLabel tone={selectedEdge.evidenceClass === "observed" ? "success" : "info"}>
                  {selectedEdge.evidenceClass}
                </StatusLabel>
              </header>
              <p>
                {nodeById.get(selectedEdge.source)?.label ?? selectedEdge.source}{" "}
                {selectedEdge.relation.replaceAll("_", " ")}{" "}
                {nodeById.get(selectedEdge.target)?.label ?? selectedEdge.target}
              </p>
              <EvidenceProvenance
                steps={[
                  {
                    label: "Evidence source",
                    value: selectedEdge.evidenceSource,
                    state: selectedEdge.evidenceSource ? "present" : "missing",
                  },
                  { label: "Relationship", value: selectedEdge.relation.replaceAll("_", " "), state: "present" },
                  {
                    label: "Integrity",
                    value: selectedEdge.verified ? "Verified" : "Unverified",
                    state: selectedEdge.verified ? "verified" : "missing",
                  },
                ]}
              />
              <dl>
                <div>
                  <dt>Observed</dt>
                  <dd>{selectedEdge.observedAt ?? "Unavailable"}</dd>
                </div>
                <div>
                  <dt>Confidence</dt>
                  <dd>{Math.round(selectedEdge.confidence * 100)}%</dd>
                </div>
              </dl>
              <ForensicDepth summary="Supporting source references">
                <div className="entity-edge-references">
                  <FileSearch />
                  <span>
                    {selectedEdge.eventIds.length
                      ? selectedEdge.eventIds.join(", ")
                      : "No event identifiers supplied by this evidence class"}
                  </span>
                </div>
              </ForensicDepth>
            </section>
          ) : null}
        </>
      ) : (
        <DataState
          compact
          state="not-collected"
          title="No focus entity"
          description="Select an evidence-backed node to inspect relationships."
        />
      )}
    </ContextRail>
  );
}
