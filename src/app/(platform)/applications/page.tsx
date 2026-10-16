import { Activity, BadgeCheck, Focus, ShieldAlert } from "lucide-react";
import { redirect } from "next/navigation";

import { PageContainer } from "@/components/layout/page-container";
import { StatusLabel } from "@/components/ui/badge";
import { hasPermission } from "@/config/rbac";
import { ApplicationInventoryWorkspace } from "@/features/soc/application-inventory-workspace";
import { requirePagePermission } from "@/lib/auth/page-authorization";
import { getLiveApplications } from "@/services/operational-views.service";
import { getUserManagementData } from "@/services/user.service";

export const dynamic = "force-dynamic";

export default async function ApplicationsPage() {
  const user = await requirePagePermission("applications.view");
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "applications.view")) redirect("/unauthorized");

  const [data, directory] = await Promise.all([getLiveApplications(user), getUserManagementData(user)]);
  const identityByEndpointKey = new Map<string, (typeof directory.users)[number]>();
  for (const person of directory.users) {
    for (const endpointKey of person.identityContext?.endpointUserKeys ?? [])
      identityByEndpointKey.set(endpointKey, person);
    if (person.identityContext?.authority === "endpoint_only") identityByEndpointKey.set(person.id, person);
  }
  const applications = data.applications.map((application) => ({
    ...application,
    observedPeople: application.userIds.slice(0, 3).map((endpointKey) => {
      const person = identityByEndpointKey.get(endpointKey);
      return {
        endpointKey,
        id: person?.id,
        label: person?.name ?? "Endpoint observed",
        authority: person?.identityContext?.authority,
      };
    }),
  }));
  const running = data.applications.filter((item) => item.running);
  const attention = data.applications.filter(
    (item) => item.elevatedSignals > 0 || (item.signatureStatus && item.signatureStatus.toLowerCase() !== "valid"),
  );
  const heroMetrics = [
    ["Running", data.summary.running, Activity],
    ["Foreground", data.summary.foreground, Focus],
    ["Valid signatures", data.summary.signed, BadgeCheck],
    ["Needs review", attention.length, ShieldAlert],
  ] as const;
  const availability =
    data.applications.length > 0
      ? null
      : data.observation.agentCount === 0
        ? {
            state: "not-collected" as const,
            title: "Application telemetry is not collected",
            description:
              "No managed endpoint is supplying process observations. This is not evidence that zero applications exist.",
          }
        : data.observation.connectedAgents === 0
          ? {
              state: "no-data-window" as const,
              title: "No live application observations",
              description:
                "Managed endpoints exist, but no endpoint is currently connected to provide live process evidence.",
            }
          : {
              state: "no-data-window" as const,
              title: "No application observations in this window",
              description:
                "The endpoint source is available, but no process/application telemetry matches the retained window.",
            };
  const trustMetrics = [
    ["Observed apps", data.summary.total],
    ["Signature valid", data.summary.signed],
    ["Foreground observed", data.summary.foreground],
    ["Elevated context", data.summary.elevated],
  ] as const;

  return (
    <PageContainer className="pb-14">
      <section className="overflow-hidden rounded-2xl border border-border/70 bg-card/62">
        <div className="grid xl:grid-cols-[minmax(0,1.25fr)_minmax(24rem,.75fr)]">
          <div className="p-6 sm:p-7">
            <div className="flex items-center gap-2">
              <StatusLabel
                tone={data.applications.length ? "success" : data.observation.agentCount ? "info" : "warning"}
              >
                {data.applications.length
                  ? "Process telemetry observed"
                  : data.observation.agentCount
                    ? "No data in window"
                    : "Not collected"}
              </StatusLabel>
              <span className="text-xs text-muted-foreground">
                Observed {new Date(data.generatedAt).toLocaleString()}
              </span>
            </div>
            <p className="mt-5 text-xs font-semibold uppercase tracking-[0.18em] text-primary">Execution surface</p>
            <h1 className="mt-1 text-3xl font-semibold tracking-[-0.045em]">Applications</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
              A trust-oriented application inventory: runtime state, foreground context, publisher/signature metadata,
              binary hash coverage and network exposure instead of another generic process table.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-px border-t border-border/60 bg-border/50 xl:border-l xl:border-t-0">
            {heroMetrics.map(([label, value, Icon]) => (
              <div className="bg-background/78 p-4" key={label}>
                <Icon className="size-4 text-primary" />
                <span className="mt-3 block text-xs uppercase tracking-[0.1em] text-muted-foreground">{label}</span>
                <strong className="mt-1 block text-xl">{value}</strong>
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <section className="rounded-2xl border border-border/70 bg-card/58 p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                Runtime inventory
              </p>
              <h2 className="mt-1 text-sm font-semibold">Observed executables</h2>
            </div>
            <span className="text-xs text-muted-foreground">{running.length} currently inferred running</span>
          </div>

          <div className="mt-4">
            <ApplicationInventoryWorkspace applications={applications} availability={availability} />
          </div>
        </section>

        <aside className="space-y-4 xl:sticky xl:top-[8.6rem] xl:self-start">
          <section className="rounded-2xl border border-border/70 bg-card/58 p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Trust coverage</p>
            <div className="mt-3 space-y-3">
              {trustMetrics.map(([label, value]) => (
                <div key={label}>
                  <div className="flex justify-between text-xs">
                    <span className="text-muted-foreground">{label}</span>
                    <strong>{value}</strong>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-secondary">
                    <span
                      className="block h-full rounded-full bg-primary"
                      style={{
                        width: `${data.summary.total ? Math.max(3, Math.round((value / data.summary.total) * 100)) : 0}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>
          <section className="rounded-2xl border border-primary/18 bg-primary/[0.035] p-4">
            <strong className="text-xs">Trust is evidence, not a verdict</strong>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">
              A missing or invalid signature is context for review, not proof of maliciousness. Hash, publisher,
              endpoint and behavior are kept separate so analysts can reason from evidence.
            </p>
          </section>
        </aside>
      </div>
    </PageContainer>
  );
}
