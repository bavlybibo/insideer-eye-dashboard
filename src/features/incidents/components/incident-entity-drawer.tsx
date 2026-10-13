"use client";

import { Activity, ExternalLink, FileSearch, HardDrive, Network, ShieldAlert, UserRound } from "lucide-react";
import Link from "next/link";

import { Drawer } from "@/components/ui/drawer";
import { StatusLabel } from "@/components/ui/badge";
import type { Incident, IncidentEntity } from "@/types/incident";

function entityHref(entity: IncidentEntity, incidentId: string) {
  const origin = encodeURIComponent(`/incidents/${incidentId}`);
  if (entity.type === "device") return `/devices/${encodeURIComponent(entity.id)}?origin=${origin}`;
  if (entity.type === "user") return `/users/${encodeURIComponent(entity.id)}?origin=${origin}`;
  if (entity.type === "policy") return `/policies/${encodeURIComponent(entity.id)}?origin=${origin}`;
  if (entity.type === "domain") return `/network?query=${encodeURIComponent(entity.name)}&origin=${origin}`;
  return `/applications?query=${encodeURIComponent(entity.name)}&origin=${origin}`;
}

function EntityIcon({ entity }: { entity: IncidentEntity }) {
  if (entity.type === "device") return <HardDrive className="size-4" />;
  if (entity.type === "user") return <UserRound className="size-4" />;
  if (entity.type === "domain") return <Network className="size-4" />;
  return <Activity className="size-4" />;
}

export function IncidentEntityDrawer({
  incident,
  entity,
  open,
  onOpenChange,
}: {
  incident: Incident;
  entity: IncidentEntity | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  if (!entity) return null;
  const evidence = incident.evidence.filter(
    (item) =>
      item.summary.toLowerCase().includes(entity.name.toLowerCase()) ||
      item.title.toLowerCase().includes(entity.name.toLowerCase()),
  );
  const timeline = incident.timeline.filter((item) =>
    `${item.title} ${item.description} ${item.actor}`.toLowerCase().includes(entity.name.toLowerCase()),
  );

  return (
    <Drawer
      className="max-w-[34rem]"
      description={`${entity.type} · ${entity.subtitle}`}
      eyebrow="Entity context"
      level="focus"
      onOpenChange={onOpenChange}
      open={open}
      title={entity.name}
      footer={
        <div className="flex flex-wrap gap-2">
          <Link
            className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-primary px-3.5 text-sm font-semibold text-primary-foreground"
            href={entityHref(entity, incident.id)}
          >
            Open full entity <ExternalLink className="size-4" />
          </Link>
          <Link
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-border px-3.5 text-sm font-semibold"
            href={`/soc/hunting?entity=${encodeURIComponent(entity.id)}&windowHours=24&origin=${encodeURIComponent(`/incidents/${incident.id}`)}`}
          >
            Hunt this entity <FileSearch className="size-4" />
          </Link>
        </div>
      }
    >
      <div className="space-y-5">
        <section className="rounded-xl border border-border/70 bg-card/45 p-4">
          <div className="flex items-center justify-between gap-3">
            <span className="grid size-10 place-items-center rounded-lg bg-primary/10 text-primary">
              <EntityIcon entity={entity} />
            </span>
            <StatusLabel
              tone={entity.riskLevel === "critical" ? "danger" : entity.riskLevel === "high" ? "warning" : "info"}
            >
              {entity.riskLevel}
            </StatusLabel>
          </div>
          <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-muted-foreground">Type</dt>
              <dd className="mt-1 capitalize">{entity.type}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Entity ID</dt>
              <dd className="mt-1 break-all font-mono text-xs">{entity.id}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs text-muted-foreground">Context</dt>
              <dd className="mt-1">{entity.subtitle}</dd>
            </div>
          </dl>
        </section>

        <section>
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold">Incident relationship</h3>
            <StatusLabel tone="info">{incident.id}</StatusLabel>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg border border-border/60 p-3">
              <strong className="block text-lg">{incident.evidence.length}</strong>
              <span className="text-xs text-muted-foreground">Evidence</span>
            </div>
            <div className="rounded-lg border border-border/60 p-3">
              <strong className="block text-lg">{incident.timeline.length}</strong>
              <span className="text-xs text-muted-foreground">Events</span>
            </div>
            <div className="rounded-lg border border-border/60 p-3">
              <strong className="block text-lg">{incident.responseActions?.length ?? 0}</strong>
              <span className="text-xs text-muted-foreground">Actions</span>
            </div>
          </div>
        </section>

        <section>
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <FileSearch className="size-4 text-primary" /> Related evidence
          </h3>
          <div className="mt-3 space-y-2">
            {(evidence.length ? evidence : incident.evidence.slice(0, 4)).map((item) => (
              <article className="rounded-lg border border-border/60 bg-background/35 p-3" key={item.id}>
                <div className="flex items-center justify-between gap-3">
                  <strong className="text-sm">{item.title}</strong>
                  <StatusLabel tone={item.confidence >= 85 ? "success" : "warning"}>{item.confidence}%</StatusLabel>
                </div>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">{item.summary}</p>
                <p className="mt-2 text-xs text-muted-foreground">
                  {item.source} · {item.capturedAt}
                </p>
              </article>
            ))}
          </div>
        </section>

        <section>
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <ShieldAlert className="size-4 text-primary" /> Related activity
          </h3>
          <div className="mt-3 space-y-2">
            {(timeline.length ? timeline : incident.timeline.slice(0, 4)).map((item) => (
              <article className="border-l-2 border-border pl-3" key={item.id}>
                <strong className="text-sm">{item.title}</strong>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">{item.description}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {item.actor} · {item.occurredAt}
                </p>
              </article>
            ))}
          </div>
        </section>
      </div>
    </Drawer>
  );
}
