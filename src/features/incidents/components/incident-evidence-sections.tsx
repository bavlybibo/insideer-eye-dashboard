"use client";

import { ArrowRight, Link2, Network, UserRound } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { EvidenceGroup, Section } from "@/components/experience/surfaces";
import { TechnicalDetails } from "@/components/experience/technical-details";
import { TextMetadata, TextSecondary, TextTechnical } from "@/components/experience/typography";
import { StatusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { incidentConfidenceTone } from "@/features/incidents/components/incident-signature-utils";
import type { Incident, IncidentEvidence } from "@/types/incident";

const evidenceCategoryLabel: Record<IncidentEvidence["type"], string> = {
  identity: "Identity",
  telemetry: "Endpoint",
  file: "File or data",
  network: "Network",
  policy: "Policy",
};

export function IncidentEvidenceWorkspace({ evidence }: { evidence: IncidentEvidence[] }) {
  const categories = useMemo(() => {
    const map = new Map<string, IncidentEvidence[]>();
    for (const item of evidence) {
      const label = evidenceCategoryLabel[item.type];
      map.set(label, [...(map.get(label) ?? []), item]);
    }
    return [...map.entries()];
  }, [evidence]);
  const [activeCategory, setActiveCategory] = useState(categories[0]?.[0] ?? "All");
  const visible: IncidentEvidence[] =
    activeCategory === "All"
      ? evidence
      : (categories.find(([label]) => label === activeCategory)?.[1] ?? []);

  return (
    <Section aria-labelledby="incident-evidence-title" id="evidence">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="incident-evidence-title" className="text-xl font-semibold tracking-[-0.025em]">Evidence workspace</h2>
          <TextSecondary className="mt-1">Compact evidence rows preserve source, integrity, freshness, relevance, and raw references.</TextSecondary>
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter evidence by category">
          <Button size="sm" variant={activeCategory === "All" ? "secondary" : "ghost"} onClick={() => setActiveCategory("All")}>All</Button>
          {categories.map(([label, items]) => (
            <Button key={label} size="sm" variant={activeCategory === label ? "secondary" : "ghost"} onClick={() => setActiveCategory(label)}>
              {label} <span className="text-muted-foreground">{items.length}</span>
            </Button>
          ))}
        </div>
      </div>

      <div className="mt-5 ie-divided-list border-y border-border/65">
        {visible.map((item) => (
          <EvidenceGroup key={item.id} className="grid gap-3 py-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold">{item.title}</h3>
                <StatusLabel tone={incidentConfidenceTone(item.confidence)}>{item.confidence}%</StatusLabel>
                <span>{evidenceCategoryLabel[item.type]}</span>
              </div>
              <TextSecondary className="mt-1">{item.summary}</TextSecondary>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                <TextMetadata>Source: {item.source}</TextMetadata>
                <TextMetadata>Observed: {item.capturedAt}</TextMetadata>
                <TextMetadata>Integrity: referenced</TextMetadata>
              </div>
            </div>
            <TechnicalDetails title="Open evidence details" className="md:w-72">
              <div className="space-y-2">
                <p>Related event: <TextTechnical>{item.id}</TextTechnical></p>
                <p>Access: authorized incident investigators</p>
                <p>Freshness: {item.capturedAt}</p>
              </div>
            </TechnicalDetails>
          </EvidenceGroup>
        ))}
      </div>
    </Section>
  );
}

export function IncidentBlastRadius({ incident }: { incident: Incident }) {
  const relationships = incident.entities.map((entity) => ({
    ...entity,
    href:
      entity.type === "device"
        ? `/devices/${entity.id}`
        : entity.type === "user"
          ? `/users/${entity.id}`
          : entity.type === "policy"
            ? `/policies/${entity.id}`
            : entity.type === "domain"
              ? `/network?query=${encodeURIComponent(entity.name)}`
              : `/applications?query=${encodeURIComponent(entity.name)}`,
  }));
  return (
    <Section aria-labelledby="incident-entities-title" id="entities">
      <div>
        <h2 id="incident-entities-title" className="text-xl font-semibold tracking-[-0.025em]">Blast radius and relationships</h2>
        <TextSecondary className="mt-1">A readable relationship list is provided alongside the visual grouping.</TextSecondary>
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {relationships.map((entity) => (
          <Link
            href={entity.href}
            key={`${entity.type}-${entity.id}`}
            className="group flex min-h-28 items-start gap-3 rounded-xl ie-outline bg-background p-4 transition hover:border-info/30 hover:bg-info/[0.025] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-info/10 text-info">
              {entity.type === "user" ? <UserRound className="size-4" /> : entity.type === "domain" ? <Network className="size-4" /> : <Link2 className="size-4" />}
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold uppercase tracking-[0.08em] text-muted-foreground">{entity.type}</span>
              <span className="mt-1 block truncate text-sm font-semibold text-foreground">{entity.name}</span>
              <span className="mt-1 block text-sm leading-5 text-muted-foreground">{entity.subtitle}</span>
              <span className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-info">Open related item <ArrowRight className="size-3" /></span>
            </span>
          </Link>
        ))}
      </div>
    </Section>
  );
}

