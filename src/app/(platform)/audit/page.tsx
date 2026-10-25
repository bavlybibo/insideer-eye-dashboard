import { AlertTriangle, CheckCircle2, Clock3, FileClock, Fingerprint, UserRound } from "lucide-react";
import { redirect } from "next/navigation";

import { PageContainer } from "@/components/layout/page-container";
import { StatusLabel } from "@/components/ui/badge";
import { DataState } from "@/components/ui/data-state";
import { hasPermission } from "@/config/rbac";
import { requirePagePermission } from "@/lib/auth/page-authorization";
import { getLiveAudit } from "@/services/operational-views.service";

export const dynamic = "force-dynamic";

export default async function AuditPage() {
  const user = await requirePagePermission("audit.view");
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "audit.view")) redirect("/unauthorized");

  const data = await getLiveAudit(user);
  const eventTypes = [...new Set(data.events.map((event) => event.type))];
  const visible = data.events.slice(0, 160);
  const summaryCards = [
    { icon: FileClock, label: "Events", value: data.summary.total, tone: "info" as const },
    { icon: CheckCircle2, label: "Success", value: data.summary.success, tone: "success" as const },
    { icon: Clock3, label: "Pending", value: data.summary.pending, tone: "warning" as const },
    { icon: AlertTriangle, label: "Failures", value: data.summary.failure, tone: data.summary.failure ? "danger" as const : "success" as const },
  ];

  return (
    <PageContainer className="pb-14">
      <section className="rounded-2xl border border-border/70 bg-card/62 p-6 sm:p-7">
        <div className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusLabel tone="success">Persistent PostgreSQL trail</StatusLabel>
              <span className="text-xs text-muted-foreground">Observed {new Date(data.generatedAt).toLocaleString()}</span>
            </div>
            <p className="mt-5 text-xs font-semibold uppercase tracking-[0.18em] text-primary">Backend core evidence</p>
            <h1 className="mt-1 text-3xl font-semibold tracking-[-0.045em]">Audit</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
              A chronological evidence stream for authentication, Agent commands, policy delivery and operator state changes.
              This view is intentionally timeline-first instead of another generic data table.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:min-w-[520px]">
            {summaryCards.map(({ icon: Icon, label, value, tone }) => (
              <div className="rounded-xl border border-border/60 bg-background/30 p-3" key={label}>
                <Icon className="size-3.5 text-primary" />
                <span className="mt-2 block text-xs uppercase tracking-[0.1em] text-muted-foreground">{label}</span>
                <strong className="mt-1 block text-lg">{value}</strong>
                <StatusLabel className="mt-2" tone={tone}>{tone}</StatusLabel>
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_19rem]">
        <section className="overflow-hidden rounded-2xl border border-border/70 bg-card/58">
          <div className="flex items-center justify-between gap-4 border-b border-border/65 px-5 py-4">
            <div><p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Chronological stream</p><h2 className="mt-1 text-sm font-semibold">Latest retained operations</h2></div>
            <span className="text-xs text-muted-foreground">Showing {visible.length} / {data.summary.total}</span>
          </div>

          <div>
            {visible.map((event, index) => (
              <article
                className="relative grid gap-3 border-b border-border/45 px-5 py-3.5 last:border-0 sm:grid-cols-[8rem_minmax(0,1fr)_10rem] sm:items-start"
                key={event.id}
              >
                <div className="relative flex items-start gap-2.5">
                  {index < visible.length - 1 ? (
                    <span className="absolute left-[7px] top-5 h-[calc(100%+1.65rem)] w-px bg-border/60" />
                  ) : null}
                  <span
                    className={
                      event.outcome === "success"
                        ? "relative z-10 mt-1 size-3.5 rounded-full border-2 border-background bg-success"
                        : event.outcome === "failure"
                          ? "relative z-10 mt-1 size-3.5 rounded-full border-2 border-background bg-danger"
                          : "relative z-10 mt-1 size-3.5 rounded-full border-2 border-background bg-warning"
                    }
                  />
                  <span className="text-xs leading-4 text-muted-foreground">{new Date(event.occurredAt).toLocaleString()}</span>
                </div>

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong className="text-xs">{event.type}</strong>
                    <StatusLabel tone={event.outcome === "success" ? "success" : event.outcome === "failure" ? "danger" : "warning"}>{event.outcome}</StatusLabel>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1"><UserRound className="size-3" />{event.actorId ?? event.actorType}</span>
                    <span className="inline-flex items-center gap-1"><Fingerprint className="size-3" />{event.targetId ?? "No target"}</span>
                  </div>
                </div>
                <code className="break-all text-xs text-muted-foreground">{event.correlationId}</code>
              </article>
            ))}
            {!visible.length ? <DataState state="observed-zero" title="0 audit events" description="The audit source is available and returned zero events in the current scope." /> : null}
          </div>
        </section>

        <aside className="space-y-4 xl:sticky xl:top-[8.6rem] xl:self-start">
          <section className="rounded-2xl border border-border/70 bg-card/58 p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Evidence coverage</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-border/55 bg-background/25 p-3"><span className="text-xs text-muted-foreground">Event types</span><strong className="mt-1 block text-xl">{eventTypes.length}</strong></div>
              <div className="rounded-xl border border-border/55 bg-background/25 p-3"><span className="text-xs text-muted-foreground">Actors</span><strong className="mt-1 block text-xl">{data.summary.actors}</strong></div>
            </div>
            <div className="mt-3 space-y-2">
              {eventTypes.slice(0, 12).map((type) => (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-border/45 bg-background/20 px-3 py-2" key={type}>
                  <span className="truncate text-xs">{type}</span>
                  <span className="text-xs text-muted-foreground">{data.events.filter((event) => event.type === type).length}</span>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-primary/18 bg-primary/[0.035] p-4">
            <strong className="text-xs">Why this page is different</strong>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">
              Audit is optimized for sequence, actor, target and correlation review. Endpoint Control is optimized for live action;
              Policies is optimized for delivery posture. The same data is no longer repeated as the same four cards plus table pattern.
            </p>
          </section>
        </aside>
      </div>
    </PageContainer>
  );
}
