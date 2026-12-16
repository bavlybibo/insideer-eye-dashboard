import { CheckCircle2, Clock3, RefreshCw, ShieldCheck, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";

import { PageContainer } from "@/components/layout/page-container";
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

  const [data, filePolicyData, privilegeData] = await Promise.all([
    getLivePolicies(user),
    getFilePolicyWorkspace(user),
    hasPermission(user.role, "privilege.view") ? getEndpointPrivilegeWorkspace(user) : null,
  ]);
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
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
        <div>
          <h1 className="text-page-title">Policies</h1>
          <p className="mt-1 text-sm text-muted-foreground">Compare assigned versions with endpoint acknowledgements.</p>
        </div>
        <div className="min-w-0 w-full sm:w-96 space-y-2">
          <div className="flex justify-between gap-2 text-sm">
            <strong>{acknowledged} of {assigned} acknowledged</strong>
            <span>{assigned ? coverage + "%" : "Unassigned"}</span>
          </div>
          <div className="flex h-2 overflow-hidden rounded bg-secondary" aria-hidden="true">
            <span className="bg-primary" style={{ width: coverage + "%" }} />
            {assigned > 0 && <span className="bg-danger" style={{ width: (failed / assigned) * 100 + "%" }} />}
          </div>
          <p className="text-sm text-muted-foreground">{pending} pending · {failed} failed</p>
        </div>
      </header>
      <div className="mt-4 space-y-3">
        <section className="space-y-3">
          {data.policies.map((policy) => {
            const state = !policy.assignedDevices ? "neutral" : policy.failed ? "danger" : policy.pending ? "warning" : "success";

            return (
              <article className="rounded-2xl border border-border/70 bg-card/58 p-4 sm:p-5" key={`${policy.id}-${policy.version}`}>
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <ShieldCheck className="size-4 text-primary" />
                      <h2 className="break-all text-base font-semibold">{policy.id}</h2>
                      <StatusLabel tone={state}>{!policy.assignedDevices ? "Unassigned" : policy.failed ? "Review" : policy.pending ? "Delivering" : "Acknowledged"}</StatusLabel>
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">
                      Version {policy.version} · Last observed {new Date(policy.lastObservedAt).toLocaleString()}
                    </p>
                  </div>
                  <span className="text-xs text-muted-foreground">{policy.assignedDevices} managed assignments</span>
                </div>

                <div className="mt-3 grid gap-x-6 lg:grid-cols-2">
                      {policy.agents.map((agent) => (
                        <div
                          className="flex flex-wrap items-center gap-3 border-t border-border/65 py-3"
                          key={agent.id}
                        >
                          <div className="min-w-0 flex-1 basis-36">
                            <strong className="block truncate text-sm">{hasPermission(user.role, "agents.view")
                              ? <Link href={"/agents/" + encodeURIComponent(agent.id)} className="text-primary hover:underline">{agent.hostname}</Link>
                              : agent.hostname}</strong>
                            <span className="text-xs text-muted-foreground capitalize" title={agent.deviceId}>{agent.os}</span>
                          </div>
                          <StatusLabel tone={agent.state === "acknowledged" ? "success" : agent.state === "failed" ? "danger" : "warning"}>
                            {agent.state}
                          </StatusLabel>
                          {hasPermission(user.role, "agents.view") && hasPermission(user.role, "agents.command.create") && (
                            <Link className="text-sm font-medium text-primary hover:underline"
                              aria-label={"Review commands for " + agent.hostname}
                              href={"/agents/" + encodeURIComponent(agent.id) + "?tab=commands#agent-command-workspace"}>
                              Commands →
                            </Link>
                          )}
                        </div>
                      ))}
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

        <aside>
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
