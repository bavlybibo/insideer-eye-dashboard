import {
  Activity,
  BadgeCheck,
  Database,
  HardDrive,
  MessageSquareMore,
  Network,
  RadioTower,
  ShieldAlert,
  ShieldCheck,
  Usb,
} from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { EndpointCommandPanel } from "@/components/operational/endpoint-command-panel";
import { LivePage, MetricGrid } from "@/components/operational/live-operations-ui";
import { StatusLabel } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { hasPermission } from "@/config/rbac";
import { UserEndpointActivity } from "@/features/users/components/user-endpoint-activity";
import { requirePagePermission } from "@/lib/auth/page-authorization";
import { getUser360 } from "@/services/user-360.service";

export const dynamic = "force-dynamic";

function sessionTone(state: string) {
  if (state === "active") return "success" as const;
  if (state === "waiting_for_consent" || state === "paused") return "warning" as const;
  if (state === "failed" || state === "declined") return "danger" as const;
  return "neutral" as const;
}

export default async function UserDetailPage({ params }: { params: Promise<{ userId: string }> }) {
  const operator = await requirePagePermission("users.view");
  if (!operator) redirect("/login");
  if (!hasPermission(operator.role, "users.view")) redirect("/unauthorized");

  const { userId } = await params;
  const view = await getUser360(userId, operator);
  if (!view) notFound();
  const { user, endpointTruth } = view;
  const activity = user.endpointActivity;
  const canCommand = hasPermission(operator.role, "agents.command.create");
  const canViewCommands = hasPermission(operator.role, "agents.command.view");
  const canViewSupport = hasPermission(operator.role, "support.view");
  const activeSessions = canViewSupport ? view.support.sessions.filter((session) => ["active", "paused", "waiting_for_consent"].includes(session.state)) : [];
  const openTickets = canViewSupport ? view.support.tickets.filter((ticket) => !["closed", "resolved"].includes(ticket.state)) : [];
  const identityAuthority = user.identityContext?.authority === "iam";

  return (
    <LivePage
      eyebrow="Unified User 360"
      title={user.name}
      description={`${user.department} · ${user.location}. IAM remains authoritative for identity/account state; the managed endpoint Agent supplies observation, risk, support and execution truth.`}
      observedAt={activity?.observedAt ?? new Date().toISOString()}
      actions={<div className="flex flex-wrap gap-2"><Link className="rounded-xl border border-border px-4 py-2 text-sm font-semibold hover:bg-accent" href="/users">Back to users</Link>{hasPermission(operator.role, "risk.view") ? <Link className="analyst-secondary-button" href={`/behavior-intelligence?user=${encodeURIComponent(user.id)}`}>Behavior history & evidence</Link> : null}{canViewSupport ? <Link className="rounded-xl border border-primary/30 bg-primary/[0.07] px-4 py-2 text-sm font-semibold text-primary hover:bg-primary/[0.12]" href="/support">Open Support</Link> : null}</div>}
    >
      <section className={`mb-5 rounded-2xl border p-4 ${identityAuthority ? "border-success/20 bg-success/[0.05]" : "border-warning/25 bg-warning/[0.06]"}`}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            {identityAuthority ? <BadgeCheck className="mt-0.5 size-5 text-success" /> : <Database className="mt-0.5 size-5 text-warning" />}
            <div>
              <strong className="text-sm">
                {identityAuthority ? "Enterprise identity authority" : "Endpoint-observed identity only"}
              </strong>
              <p className="mt-1 max-w-3xl text-xs leading-5 text-muted-foreground">
                {identityAuthority
                  ? "Name, email, role, department and account state come from IAM/OIDC/SCIM. Endpoint fields enrich the person without overwriting directory truth."
                  : "This endpoint identity has not been linked to a canonical IAM account. Activity remains visible, but the dashboard does not promote it to a directory identity."}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2"><StatusLabel tone={identityAuthority ? "success" : "warning"}>{user.identityContext?.linkState ?? "unlinked"}</StatusLabel>{user.identityContext?.matchMethod ? <StatusLabel tone="neutral">{user.identityContext.matchMethod.replaceAll("_", " ")}</StatusLabel> : null}</div>
        </div>
      </section>

      <MetricGrid items={[
        { label: "Risk", value: user.riskScore, detail: `${user.riskLevel} review priority`, icon: ShieldAlert, tone: user.riskScore >= 75 ? "danger" : user.riskScore >= 50 ? "warning" : "success" },
        { label: "Managed endpoints", value: user.devices.length, detail: `${view.agents.filter((agent) => agent.status === "healthy").length} healthy Agents`, icon: HardDrive, tone: view.agents.some((agent) => agent.status !== "healthy") ? "warning" : "success" },
        { label: "Action required", value: canViewSupport ? openTickets.filter((ticket) => ticket.requiresEmployeeAction).length : view.incidents.filter((incident) => incident.status === "new" || incident.status === "investigating").length, detail: canViewSupport ? `${openTickets.length} open support requests` : `${view.incidents.length} related incidents`, icon: MessageSquareMore, tone: canViewSupport && openTickets.some((ticket) => ticket.requiresEmployeeAction) ? "warning" : "info" },
        { label: "Attended support", value: activeSessions.length, detail: activeSessions.length ? `${activeSessions[0]?.accessLevel.replaceAll("_", " ")} · ${activeSessions[0]?.providerState}` : "No active attended session", icon: RadioTower, tone: activeSessions.length ? "warning" : "success" },
      ]} />

      <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="grid content-start gap-5">
          <Card>
            <CardHeader><CardTitle>Observed endpoint activity</CardTitle></CardHeader>
            <CardContent><UserEndpointActivity user={user} /></CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Platform truth & sensor fidelity</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {([ ["P0", "Critical"], ["P1", "High"], ["P2", "Medium"], ["P3", "Low"] ] as const).map(([priority, label]) => <div className="rounded-xl border border-border/70 bg-background/40 p-3" key={priority}><span className="text-xs font-semibold uppercase tracking-[.13em] text-muted-foreground">{label} events</span><strong className="mt-1 block text-xl">{endpointTruth.priorityCounts[priority]}</strong></div>)}
              </div>
              <div className="grid gap-3 md:grid-cols-3">
                <div className="rounded-xl border border-border/70 bg-background/40 p-3"><span className="text-xs text-muted-foreground">Registry persistence</span><strong className="mt-1 block text-sm">{endpointTruth.registryPersistenceEvents} observed events</strong></div>
                <div className="rounded-xl border border-border/70 bg-background/40 p-3"><span className="text-xs text-muted-foreground">Agent sessions</span><strong className="mt-1 block text-sm">{endpointTruth.agentSessionIds.length || "Not reported"}</strong></div>
                <div className="rounded-xl border border-border/70 bg-background/40 p-3"><span className="text-xs text-muted-foreground">Transport sequence</span><strong className="mt-1 block text-sm">{endpointTruth.highestTransportSequence ?? "Not reported"}</strong></div>
              </div>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {endpointTruth.sensorFidelity.map((sensor) => <div className="flex items-center justify-between gap-3 rounded-lg border border-border/60 px-3 py-2 text-xs" key={`${sensor.agentId}:${sensor.sensorId}`}><span className="truncate">{sensor.sensorId.replaceAll("_", " ")}</span><StatusLabel tone={sensor.state === "active" ? "success" : sensor.state === "degraded" ? "warning" : "neutral"}>{sensor.fidelity ?? sensor.state}</StatusLabel></div>)}
              </div>
              <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-3"><ShieldCheck className="size-4 text-primary" /><span className="text-xs text-muted-foreground">Command trust</span><StatusLabel tone={endpointTruth.commandTrustConfigured ? "success" : "warning"}>{endpointTruth.commandTrustConfigured ? `Ed25519 · ${endpointTruth.commandTrustKeyId ?? "configured"}` : "Signing key not configured"}</StatusLabel></div>
            </CardContent>
          </Card>

          {canViewSupport ? <Card>
            <CardHeader><div className="flex items-center justify-between gap-3"><CardTitle>Support & Security communication</CardTitle><Link className="text-xs font-semibold text-primary hover:underline" href="/support">Open workspace →</Link></div></CardHeader>
            <CardContent className="space-y-3">
              {view.support.tickets.slice(0, 8).map((ticket) => {
                const ticketMessages = view.support.messages.filter((message) => message.ticketId === ticket.id);
                const latest = ticketMessages.at(-1);
                return (
                  <section className="rounded-xl border border-border/70 bg-background/40 p-3" key={ticket.id}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <strong className="text-sm">{ticket.title}</strong>
                        <p className="mt-1 text-xs text-muted-foreground">{ticket.id} · {ticket.owner}</p>
                      </div>
                      <div className="flex gap-2">
                        <StatusLabel tone={ticket.requiresEmployeeAction ? "warning" : "neutral"}>
                          {ticket.state.replaceAll("_", " ")}
                        </StatusLabel>
                        {ticket.unreadMessages ? <StatusLabel tone="info">{ticket.unreadMessages} unread</StatusLabel> : null}
                      </div>
                    </div>
                    {latest ? (
                      <p className="mt-3 text-xs leading-5 text-muted-foreground">
                        Latest: {latest.senderDisplayName} · {latest.deliveryState} · {new Date(latest.createdAt).toLocaleString()}
                      </p>
                    ) : null}
                  </section>
                );
              })}
              {!view.support.tickets.length ? <p className="text-sm text-muted-foreground">No support communication is linked to this user.</p> : null}
            </CardContent>
          </Card> : null}

          {canViewSupport && view.support.sessions.length ? <Card>
            <CardHeader><CardTitle>Attended remote-support history</CardTitle></CardHeader>
            <CardContent className="grid gap-3 md:grid-cols-2">
              {view.support.sessions.slice(0, 8).map((session) => (
                <section className="rounded-xl border border-border/70 bg-background/40 p-3" key={session.id}>
                  <div className="flex items-center justify-between gap-2">
                    <strong className="text-sm">{session.technician.displayName}</strong>
                    <StatusLabel tone={sessionTone(session.state)}>{session.state.replaceAll("_", " ")}</StatusLabel>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {session.technician.role} · {session.accessLevel.replaceAll("_", " ")}
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                    <div><span className="text-muted-foreground">Provider</span><strong className="mt-1 block break-all">{session.providerState}</strong></div>
                    <div><span className="text-muted-foreground">Transcript</span><strong className="mt-1 block">{session.auditEntries.length} entries</strong></div>
                  </div>
                  {session.providerState === "media_provider_pending" ? (
                    <p className="mt-3 text-xs leading-5 text-warning">
                      Consent/authorization exists independently from media truth; no screen visibility is claimed.
                    </p>
                  ) : null}
                </section>
              ))}
            </CardContent>
          </Card> : null}

          {canViewCommands ? <Card>
            <CardHeader><CardTitle>Response & command history</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {view.commands.slice(0, 12).map((command) => (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-background/40 px-3 py-2" key={command.id}>
                  <div>
                    <strong className="text-xs">{command.commandType.replaceAll("_", " ")}</strong>
                    <p className="mt-1 text-xs text-muted-foreground">{command.reason}</p>
                  </div>
                  <StatusLabel tone={command.state === "completed" ? "success" : command.state === "failed" ? "danger" : "neutral"}>
                    {command.state}
                  </StatusLabel>
                </div>
              ))}
              {!view.commands.length ? <p className="text-sm text-muted-foreground">No governed Agent command history is linked to this user.</p> : null}
            </CardContent>
          </Card> : null}
        </div>

        <aside className="grid content-start gap-4">
          <Card>
            <CardHeader><CardTitle>Identity & endpoint bindings</CardTitle></CardHeader>
            <CardContent className="space-y-3 text-xs leading-5">
              <div><span className="text-muted-foreground">Authority</span><p className="font-semibold">{identityAuthority ? "IAM / OIDC / SCIM" : "Endpoint observation only"}</p></div>
              <div><span className="text-muted-foreground">Email</span><p className="break-all font-medium">{user.email}</p></div>
              <div><span className="text-muted-foreground">Role / department</span><p className="font-medium">{user.roleLabel} · {user.department}</p></div>
              <div><span className="text-muted-foreground">Endpoint keys</span><div className="mt-1 space-y-1">{user.identityContext?.endpointUserKeys.map((key) => <code className="block break-all rounded bg-muted/45 px-2 py-1" key={key}>{key}</code>) ?? <span>None linked</span>}</div></div>
              <p className="border-t border-border/60 pt-3 text-muted-foreground">Directory truth never comes from endpoint telemetry. The Agent can enrich activity and risk, but cannot change name, email, role, department or account state.</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Managed devices</CardTitle></CardHeader>
            <CardContent className="grid gap-3">
              {user.devices.map((device) => (
                <section className="rounded-xl border border-border/70 bg-background/40 p-3" key={device.id}>
                  <div className="flex items-start justify-between gap-3"><div><strong className="text-sm">{device.hostname}</strong><p className="mt-1 break-all text-xs text-muted-foreground">{device.os} · {device.id}</p></div><StatusLabel tone={device.status === "healthy" ? "success" : "warning"}>{device.status}</StatusLabel></div>
                  <div className="mt-3">{canCommand ? <EndpointCommandPanel agentId={device.agentId} compact /> : <p className="text-xs text-muted-foreground">This role can inspect the endpoint but cannot issue Agent commands.</p>}</div>
                </section>
              ))}
              {!user.devices.length ? <p className="text-sm text-muted-foreground">No managed device is linked to this identity.</p> : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Evidence boundary</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-xs leading-5 text-muted-foreground">
              <p><strong className="text-foreground">Endpoint:</strong> process/network/USB/file metadata, registry persistence metadata and detection context.</p>
              <p><strong className="text-foreground">Excluded:</strong> raw command lines, raw file contents, keystrokes, clipboard contents, browser URLs, window titles and packet contents.</p>
              <p><strong className="text-foreground">Support:</strong> intentional IT/employee message content lives only in the dedicated support domain.</p>
            </CardContent>
          </Card>
        </aside>
      </div>
    </LivePage>
  );
}
