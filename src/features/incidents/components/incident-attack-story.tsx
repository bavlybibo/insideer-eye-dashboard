"use client";

import { Activity, ArrowRight, ShieldAlert } from "lucide-react";
import { useMemo, useState } from "react";

import { InlineSurface, Panel, Section } from "@/components/experience/surfaces";
import { TechnicalDetails } from "@/components/experience/technical-details";
import { TextBody, TextMetadata, TextSecondary, TextTechnical } from "@/components/experience/typography";
import { StatusLabel } from "@/components/ui/badge";
import { incidentConfidenceTone } from "@/features/incidents/components/incident-signature-utils";
import { cn } from "@/lib/utils";
import type { Incident } from "@/types/incident";

type AttackStoryStep = {
  id: string;
  label: string;
  detail: string;
  time?: string;
  source?: string;
  confidence?: number;
  state: "observed" | "suspected" | "blocked";
  entity: "action" | "identity" | "device" | "entry" | "target";
  eventIds: string[];
  evidenceIds: string[];
  entityIds: string[];
  detectionId?: string;
};

export function IncidentAttackStory({ incident }: { incident: Incident }) {
  const steps = useMemo<AttackStoryStep[]>(
    () =>
      incident.attackPath.map((step) => ({
        id: step.id,
        label: step.label,
        detail: step.detail,
        time: step.occurredAt,
        source: step.source,
        confidence: step.confidence,
        state: step.state,
        entity: step.type,
        eventIds: step.eventIds ?? [],
        evidenceIds: step.evidenceIds ?? [],
        entityIds: step.entityIds ?? [],
        detectionId: step.detectionId,
      })),
    [incident.attackPath],
  );
  const [selectedId, setSelectedId] = useState(steps[0]?.id ?? "");
  const selected = steps.find((step) => step.id === selectedId) ?? steps[0];
  const linkedCount = steps.filter(
    (step) => step.eventIds.length || step.evidenceIds.length || step.entityIds.length,
  ).length;

  return (
    <Section aria-labelledby="incident-story-title" id="story">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.12em] text-danger">Primary visualization</p>
          <h2 id="incident-story-title" className="mt-1 text-xl font-semibold tracking-[-0.025em]">
            Attack story
          </h2>
          <TextSecondary className="mt-1">
            Every step is rendered from explicit event, evidence, and entity references. Array position is never used to
            infer a relationship.
          </TextSecondary>
        </div>
        <StatusLabel tone={linkedCount === steps.length ? "success" : "warning"}>
          {linkedCount}/{steps.length} explicitly linked
        </StatusLabel>
      </div>

      {steps.length ? (
        <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(17rem,0.42fr)]">
          <div className="overflow-x-auto pb-2">
            <ol className="flex min-w-max items-start gap-0" aria-label="Incident attack story steps">
              {steps.map((step, index) => {
                const selectedStep = step.id === selected?.id;
                const linked = step.eventIds.length > 0 || step.evidenceIds.length > 0 || step.entityIds.length > 0;
                return (
                  <li className="flex items-start" key={step.id}>
                    <button
                      type="button"
                      aria-pressed={selectedStep}
                      onClick={() => setSelectedId(step.id)}
                      className={cn(
                        "group w-44 rounded-xl border px-3 py-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
                        selectedStep
                          ? "border-danger/35 bg-danger/[0.06] shadow-[0_16px_35px_-30px_rgb(220_38_38/0.75)]"
                          : "border-border/65 bg-background hover:border-danger/20 hover:bg-muted/28",
                      )}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span
                          className={cn(
                            "grid size-7 place-items-center rounded-lg",
                            selectedStep ? "bg-danger/12 text-danger" : "bg-muted text-muted-foreground",
                          )}
                        >
                          {step.state === "blocked" ? (
                            <ShieldAlert className="size-4" />
                          ) : (
                            <Activity className="size-4" />
                          )}
                        </span>
                        <StatusLabel tone={linked ? "info" : "warning"}>{linked ? "Linked" : "Incomplete"}</StatusLabel>
                      </span>
                      <span className="mt-3 block text-sm font-semibold leading-5 text-foreground">{step.label}</span>
                      <span className="mt-1 block text-sm leading-5 text-muted-foreground">{step.entity}</span>
                      <TextMetadata className="mt-2 inline-block">{step.time ?? "Timestamp unavailable"}</TextMetadata>
                    </button>
                    {index < steps.length - 1 ? (
                      <ArrowRight className="mx-2 mt-8 size-4 shrink-0 text-border-strong" aria-hidden="true" />
                    ) : null}
                  </li>
                );
              })}
            </ol>
          </div>

          {selected ? (
            <Panel className="border-danger/18 bg-danger/[0.025]">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <TextMetadata>Selected story step</TextMetadata>
                  <h3 className="mt-1 text-base font-semibold">{selected.label}</h3>
                </div>
                {typeof selected.confidence === "number" ? (
                  <StatusLabel tone={incidentConfidenceTone(selected.confidence)}>
                    {selected.confidence}% confidence
                  </StatusLabel>
                ) : (
                  <StatusLabel tone="warning">Confidence unavailable</StatusLabel>
                )}
              </div>
              <TextBody className="mt-3 text-foreground/82">{selected.detail}</TextBody>
              <dl className="mt-4 space-y-2 text-sm">
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Source</dt>
                  <dd className="text-right font-medium">{selected.source ?? "Not linked"}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Entity type</dt>
                  <dd className="capitalize">{selected.entity}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Observed</dt>
                  <dd>{selected.time ?? "Unavailable"}</dd>
                </div>
              </dl>
              <TechnicalDetails className="mt-4" description="Explicit relationship references">
                <div className="space-y-2">
                  <p>
                    Event IDs:{" "}
                    <TextTechnical>
                      {selected.eventIds.length ? selected.eventIds.join(", ") : "None linked"}
                    </TextTechnical>
                  </p>
                  <p>
                    Evidence IDs:{" "}
                    <TextTechnical>
                      {selected.evidenceIds.length ? selected.evidenceIds.join(", ") : "None linked"}
                    </TextTechnical>
                  </p>
                  <p>
                    Entity IDs:{" "}
                    <TextTechnical>
                      {selected.entityIds.length ? selected.entityIds.join(", ") : "None linked"}
                    </TextTechnical>
                  </p>
                  {selected.detectionId ? (
                    <p>
                      Detection: <TextTechnical>{selected.detectionId}</TextTechnical>
                    </p>
                  ) : null}
                </div>
              </TechnicalDetails>
            </Panel>
          ) : null}
        </div>
      ) : (
        <InlineSurface className="mt-5">No explicitly linked story is available for this incident.</InlineSurface>
      )}
    </Section>
  );
}
