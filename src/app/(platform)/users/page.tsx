import { HardDrive, MonitorDot, ShieldAlert, Users } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";

import { PageContainer } from "@/components/layout/page-container";
import { StatusLabel } from "@/components/ui/badge";
import { hasPermission } from "@/config/rbac";
import { AccessRequestQueue } from "@/features/users/components/access-request-queue";
import { UserDirectoryWorkspace } from "@/features/users/components/user-directory-workspace";
import { requirePagePermission } from "@/lib/auth/page-authorization";
import { getUserManagementData } from "@/services/user.service";
import { listRegistrationRequests } from "@/services/registration-request.service";

export const dynamic = "force-dynamic";

export default async function UsersPage() {
  const operator = await requirePagePermission("users.view");
  if (!operator) redirect("/login");
  if (!hasPermission(operator.role, "users.view")) redirect("/unauthorized");

  const canManageUsers = hasPermission(operator.role, "users.manage");
  const [data, accessRequests] = await Promise.all([
    getUserManagementData(operator),
    canManageUsers ? listRegistrationRequests(operator) : Promise.resolve([]),
  ]);
  const activeProcesses = data.users.reduce(
    (sum, user) => sum + (user.endpointActivity?.counts.activeProcesses ?? 0),
    0,
  );
  const endpointAlerts = data.users.reduce((sum, user) => sum + (user.endpointActivity?.counts.alerts ?? 0), 0);
  const devices = data.users.reduce((sum, user) => sum + user.devices.length, 0);
  const liveUsers = data.users.filter((user) => user.endpointActivity?.foregroundApplication).length;
  const attention = [...data.users]
    .filter((user) => user.riskScore >= 50 || (user.endpointActivity?.counts.alerts ?? 0) > 0)
    .sort((a, b) => b.riskScore - a.riskScore)
    .slice(0, 8);

  return (
    <PageContainer className="pb-14">
      <section className="overflow-hidden rounded-2xl border border-border/70 bg-card/62">
        <div className="grid xl:grid-cols-[minmax(0,1.15fr)_minmax(28rem,.85fr)]">
          <div className="p-6 sm:p-7">
            <div className="flex flex-wrap items-center gap-2">
              <StatusLabel tone={data.users.length ? "success" : "warning"}>
                {data.metadata.mode === "unified"
                  ? "IAM + endpoint unified"
                  : data.metadata.mode === "agent"
                    ? "Endpoint identity live"
                    : "Directory identity"}
              </StatusLabel>
              <span className="text-xs text-muted-foreground">
                Observed {new Date(data.metadata.observedAt).toLocaleString()}
              </span>
            </div>
            <p className="mt-5 text-xs font-semibold uppercase tracking-[0.18em] text-primary">
              Identity + endpoint + support plane
            </p>
            <h1 className="mt-1 text-3xl font-semibold tracking-[-0.045em]">Users</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
              Start from the authoritative person, then pivot into linked endpoints, active applications, network/USB
              activity, detections and support state. IAM fields are never overwritten by endpoint attribution; unlinked
              endpoint identities remain explicitly marked.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-px border-t border-border/60 bg-border/50 sm:grid-cols-4 xl:border-l xl:border-t-0 xl:grid-cols-2">
            {[
              ["Observed people", data.users.length, Users],
              ["Live foreground", liveUsers, MonitorDot],
              ["Assigned devices", devices, HardDrive],
              ["Active alerts", endpointAlerts, ShieldAlert],
            ].map(([label, value, Icon]) => {
              const MetricIcon = Icon as typeof Users;
              return (
                <div className="bg-background/78 p-4" key={String(label)}>
                  <MetricIcon className="size-4 text-primary" />
                  <span className="mt-3 block text-xs uppercase tracking-[0.11em] text-muted-foreground">
                    {String(label)}
                  </span>
                  <strong className="mt-1 block text-xl">{String(value)}</strong>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {canManageUsers ? <AccessRequestQueue requests={accessRequests} /> : null}

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_21rem]">
        <section className="rounded-2xl border border-border/70 bg-card/58 p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                Live people lanes
              </p>
              <h2 className="mt-1 text-sm font-semibold">Endpoint-observed sessions</h2>
            </div>
            <span className="text-xs text-muted-foreground">{activeProcesses} running process observations</span>
          </div>
          <div className="mt-4">
            <UserDirectoryWorkspace users={data.users} />
          </div>
        </section>

        <aside className="space-y-4 xl:sticky xl:top-[8.6rem] xl:self-start">
          <section className="rounded-2xl border border-border/70 bg-card/58 p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Attention queue</p>
            <div className="mt-3 space-y-2">
              {attention.map((user) => (
                <Link
                  className="flex items-center gap-2 rounded-lg border border-border/50 bg-background/25 p-2.5 hover:border-primary/30"
                  href={`/users/${encodeURIComponent(user.id)}`}
                  key={user.id}
                >
                  <span className="grid size-7 place-items-center rounded-lg bg-primary/8 text-xs font-bold text-primary">
                    {user.initials}
                  </span>
                  <span className="min-w-0 flex-1">
                    <strong className="block truncate text-xs">{user.name}</strong>
                    <small className="text-xs text-muted-foreground">
                      {user.endpointActivity?.counts.alerts ?? 0} alerts · {user.devices.length} devices
                    </small>
                  </span>
                  <StatusLabel tone={user.riskScore >= 75 ? "danger" : "warning"}>{user.riskScore}</StatusLabel>
                </Link>
              ))}
              {!attention.length ? (
                <p className="text-xs text-muted-foreground">No user currently needs risk review.</p>
              ) : null}
            </div>
          </section>
          <section className="rounded-2xl border border-primary/18 bg-primary/[0.035] p-4">
            <strong className="text-xs">Privacy boundary</strong>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">
              Foreground collection stores process name/PID only. Clipboard collection stores change count, source
              application and format category only. No content is read.
            </p>
          </section>
        </aside>
      </div>
    </PageContainer>
  );
}
