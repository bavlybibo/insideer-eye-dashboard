import { CheckCircle2, Clock3, RefreshCw, ShieldCheck, TriangleAlert } from "lucide-react";
import { redirect } from "next/navigation";

import { PageContainer } from "@/components/layout/page-container";
import { EndpointCommandPanel } from "@/components/operational/endpoint-command-panel";
import { EndpointPrivilegePanel } from "@/features/remediation/endpoint-privilege-panel";
import { FilePolicyWorkspace } from "@/features/policies/file-policy-workspace";
import { StatusLabel } from "@/components/ui/badge";
import { hasPermission } from "@/config/rbac";
import { requirePagePermission } from "@/lib/auth/page-authorization";
import { getLivePolicies } from "@/services/operational-views.service";
import { getFilePolicyWorkspace } from "@/services/file-policy.service";
import { getEndpointPrivilegeWorkspace } from "@/services/remediation";

export const dynamic = "force-dynamic";

export default async function PoliciesPage() {
  const user = await requirePagePermission("policies.view");
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "policies.view")) redirect("/unauthorized");

  const data = await getLivePolicies(user);
  const filePolicyData = await getFilePolicyWorkspace(user);
  const privilegeData = hasPermission(user.role, "privilege.view") ? await getEndpointPrivilegeWorkspace(user) : null;
  const assigned = data.policies.reduce((sum, policy) => sum + policy.assignedDevices, 0);
  const acknowledged = data.policies.reduce((sum, policy) => sum + policy.acknowledged, 0);
  const pending = data.policies.reduce((sum, policy) => sum + policy.pending, 0);
  const failed = data.policies.reduce((sum, policy) => sum + policy.failed, 0);
  const coverage = assigned ? Math.round((acknowledged / assigned) * 100) : 0;

  const legend = [
    { icon: CheckCircle2, label: "Acknowledged", detail: "Exact version confirmed by Agent", tone: "success" as const },
    { icon: Clock3, label: "Pending", detail: "Assignment exists but acknowledgement is outstanding", tone: "warning" as const },
    { icon: TriangleAlert, label: "Failed", detail: "Delivery or verification requires review", tone: "danger" as const },
    { icon: RefreshCw, label: "Refresh", detail: "Requests current policy again through the Agent", tone: "info" as const },
  ];

  return (
    <PageContainer className="pb-14">
      <section className="rounded-2xl border border-border/70 bg-card/62 p-6 sm:p-7">
        <div className="flex flex-col gap-6 xl:flex-row xl:items-end xl:justify-between">
          <div className="max-w-3xl">
            <div className="flex flex-wrap items-center gap-2">
              <StatusLabel tone={!assigned ? "neutral" : failed ? "danger" : pending ? "warning" : "success"}>
                {!assigned ? "No assignments" : failed ? "Delivery failures" : pending ? "Delivery pending" : "Fleet acknowledged"}
              </StatusLabel>
              <span className="text-xs text-muted-foreground">
                Observed {new Date(data.generatedAt).toLocaleString()}
              </span>
            </div>
            <p className="mt-5 text-xs font-semibold uppercase tracking-[0.18em] text-primary">
              Policy delivery control plane
            </p>
            <h1 className="mt-1 text-3xl font-semibold tracking-[-0.045em]">Policies</h1>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Versioned policy delivery, acknowledgement and refresh state across connected Native Agents —
              separated from endpoint investigation so this page stays focused on enforcement posture.
            </p>
          </div>

          <div className="w-full min-w-0 xl:w-80 rounded-xl border border-border/65 bg-background/30 p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground">Acknowledgement coverage</span>
              <strong className="text-2xl">{assigned ? `${coverage}%` : "—"}</strong>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-secondary">
              <span
                className="block h-full rounded-full bg-gradient-to-r from-primary to-cyan-400"
                style={{ width: `${coverage}%` }}
              />
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs text-muted-foreground">
              <span><b className="block text-sm text-foreground">{assigned}</b>assigned</span>
              <span><b className="block text-sm text-warning">{pending}</b>pending</span>
              <span><b className="block text-sm text-danger">{failed}</b>failed</span>
            </div>
          </div>
        </div>
      </section>

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <section className="space-y-3">
          {data.policies.map((policy) => {
            const policyCoverage = policy.assignedDevices
              ? Math.round((policy.acknowledged / policy.assignedDevices) * 100)
              : 0;
            const state = !policy.assignedDevices ? "neutral" : policy.failed ? "danger" : policy.pending ? "warning" : "success";

            return (
              <article className="rounded-2xl border border-border/70 bg-card/58 p-4 sm:p-5" key={`${policy.id}-${policy.version}`}>
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <ShieldCheck className="size-4 text-primary" />
                      <h2 className="text-sm font-semibold">{policy.id}</h2>
                      <StatusLabel tone={state}>{!policy.assignedDevices ? "Unassigned" : policy.failed ? "Review" : policy.pending ? "Delivering" : "Acknowledged"}</StatusLabel>
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">
                      Version {policy.version} · Last observed {new Date(policy.lastObservedAt).toLocaleString()}
                    </p>
                  </div>
                  <span className="text-xs text-muted-foreground">{policy.assignedDevices} managed assignments</span>
                </div>

                <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1fr)_16rem]">
                  <div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-muted-foreground">Fleet delivery</span>
                      <strong>{policy.assignedDevices ? `${policyCoverage}%` : "—"}</strong>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-secondary">
                      <span className="block h-full rounded-full bg-primary" style={{ width: `${policyCoverage}%` }} />
                    </div>
                    <div className="mt-4 grid gap-2 sm:grid-cols-2">
                      {policy.agents.map((agent) => (
                        <div
                          className="flex items-center justify-between gap-2 rounded-xl border border-border/55 bg-background/25 px-3 py-2.5"
                          key={agent.id}
                        >
                          <div className="min-w-0">
                            <strong className="block truncate text-xs">{agent.hostname}</strong>
                            <span className="text-xs text-muted-foreground">{agent.deviceId}</span>
                          </div>
                          <StatusLabel tone={agent.state === "acknowledged" ? "success" : agent.state === "failed" ? "danger" : "warning"}>
                            {agent.state}
                          </StatusLabel>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-xl border border-border/60 bg-background/25 p-3">
                    <p className="text-xs font-semibold uppercase tracking-[0.13em] text-muted-foreground">Delivery facts</p>
                    <div className="mt-2 space-y-2 text-xs">
                      <div className="flex justify-between"><span className="text-muted-foreground">Assigned</span><strong>{policy.assignedDevices}</strong></div>
                      <div className="flex justify-between"><span className="text-muted-foreground">Acknowledged</span><strong className="text-success">{policy.acknowledged}</strong></div>
                      <div className="flex justify-between"><span className="text-muted-foreground">Pending</span><strong className="text-warning">{policy.pending}</strong></div>
                      <div className="flex justify-between"><span className="text-muted-foreground">Failed</span><strong className="text-danger">{policy.failed}</strong></div>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
          {!data.policies.length ? (
            <div className="rounded-2xl border border-dashed border-border p-12 text-center text-sm text-muted-foreground">
              No Agent policy assignment exists.
            </div>
          ) : null}
        </section>

        <aside className="space-y-4 xl:sticky xl:top-[8.6rem] xl:self-start">
          <section className="rounded-2xl border border-border/70 bg-card/58 p-4">
            <div className="flex items-center gap-2"><ShieldCheck className="size-4 text-primary" /><h2 className="text-sm font-semibold">Policy operations</h2></div>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">
              Refresh policy through the authenticated Agent. Policy authoring and endpoint evidence remain separate workflows.
            </p>
            {data.policies[0]?.agents[0]?.id ? (
              <div className="mt-4"><EndpointCommandPanel agentId={data.policies[0].agents[0].id} compact /></div>
            ) : null}
          </section>

          <details className="analyst-disclosure"><summary>Delivery state reference</summary><div>
            <div className="mt-3 space-y-3">
              {legend.map(({ icon: Icon, label, detail, tone }) => (
                <div className="flex gap-2.5" key={label}>
                  <Icon className="mt-0.5 size-4 text-primary" />
                  <div><StatusLabel tone={tone}>{label}</StatusLabel><p className="mt-1 text-xs leading-4 text-muted-foreground">{detail}</p></div>
                </div>
              ))}
            </div>
          </div></details>
        </aside>
      </div>

      <FilePolicyWorkspace
        canManage={hasPermission(user.role, "policies.manage")}
        workspace={filePolicyData}
      />

      {privilegeData ? (
        <EndpointPrivilegePanel
          canApprove={hasPermission(user.role, "privilege.approve")}
          canManage={hasPermission(user.role, "privilege.manage")}
          data={privilegeData}
        />
      ) : null}
    </PageContainer>
  );
}
