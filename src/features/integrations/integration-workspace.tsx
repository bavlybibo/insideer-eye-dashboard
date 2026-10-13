"use client";

import { useMemo, useState, useTransition } from "react";
import { Activity, Cable, DatabaseZap, Plus, RefreshCw, Send, ShieldCheck } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { StatusLabel } from "@/components/ui/badge";
import { DataState } from "@/components/ui/data-state";
import { DataTable } from "@/components/ui/data-table";
import { createIntegration, refreshIntegrationWorkspace, runIntegrationAction } from "@/services/data-fabric.client";
import type { IntegrationKind, IntegrationTemplate, IntegrationWorkspace } from "@/types/data-fabric";

function healthTone(health: string) {
  if (health === "healthy") return "success" as const;
  if (health === "error") return "danger" as const;
  if (health === "degraded") return "warning" as const;
  return "info" as const;
}

function SummaryCard(props: { label: string; value: string | number; detail: string; icon: typeof Activity }) {
  const Icon = props.icon;
  return (
    <article className="rounded-2xl border border-border/70 bg-card/62 p-4">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[.13em] text-muted-foreground">{props.label}</p>
          <strong className="mt-2 block text-lg">{props.value}</strong>
        </div>
        <Icon className="size-5 text-primary" />
      </div>
      <p className="mt-3 text-xs leading-5 text-muted-foreground">{props.detail}</p>
    </article>
  );
}

export function IntegrationWorkspaceView({ initial, canManage }: { initial: IntegrationWorkspace; canManage: boolean }) {
  const [workspace, setWorkspace] = useState(initial);
  const [selectedKind, setSelectedKind] = useState<IntegrationKind>("entra");
  const [mappingProfile, setMappingProfile] = useState("entra.signin");
  const [providerSetting, setProviderSetting] = useState("");
  const [name, setName] = useState("Microsoft Entra ID");
  const [baseUrl, setBaseUrl] = useState("");
  const [secretRef, setSecretRef] = useState("");
  const [webhookToken, setWebhookToken] = useState("");
  const [message, setMessage] = useState<string>();
  const [pending, startTransition] = useTransition();
  const template = useMemo(
    () => workspace.templates.find((item) => item.kind === selectedKind) as IntegrationTemplate | undefined,
    [selectedKind, workspace.templates],
  );

  async function refresh() {
    setWorkspace(await refreshIntegrationWorkspace());
  }

  function act(work: () => Promise<unknown>) {
    setMessage(undefined);
    startTransition(async () => {
      try {
        await work();
        await refresh();
        setMessage("Operation completed and the workspace was refreshed.");
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "Operation failed.");
      }
    });
  }

  function create() {
    if (!template) return;
    act(() => createIntegration({
      name,
      kind: selectedKind,
      transport: template.defaultTransport,
      baseUrl: baseUrl || undefined,
      secretRef: secretRef ? secretRef as `env:${string}` | `external:${string}` : undefined,
      webhookToken: webhookToken || undefined,
      mappingProfile,
      settings: selectedKind === "jira" && providerSetting ? { projectKey: providerSetting } :
        selectedKind === "servicenow" && providerSetting ? { table: providerSetting } :
          selectedKind === "google_workspace" && providerSetting ? { applicationName: providerSetting } : undefined,
    }));
  }

  return (
    <PageContainer className="pb-14">
      <header className="soc-compact-header">
        <div>
          <p className="soc-compact-eyebrow">Administration · Open data fabric</p>
          <div className="flex flex-wrap items-center gap-3">
            <h1>Open Data Fabric &amp; Integrations</h1>
            <StatusLabel tone="info">OCSF + OpenTelemetry</StatusLabel>
          </div>
          <p>
            Normalize third-party security events into one evidence model while keeping platform observability separate.
            OCSF is security-data semantics; OpenTelemetry is platform traces, metrics and logs.
          </p>
        </div>
        <div className="soc-header-kpis">
          <span><b>{workspace.connectors.length}</b> connectors</span>
          <span><b>{workspace.eventSummary.last24h}</b> events · 24h</span>
          <span><b>{workspace.deliverySummary.failed}</b> failed deliveries</span>
        </div>
      </header>

      <section className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <SummaryCard
          icon={ShieldCheck}
          label="Security data model"
          value="OCSF"
          detail="Canonical security-event classification and vendor-neutral export mapping. Raw source payloads are hash-only by default."
        />
        <SummaryCard
          icon={Activity}
          label="Platform observability"
          value="OpenTelemetry"
          detail={workspace.observability.otelConfigured
            ? "External OTel SDK/exporter configuration detected. Security events never become OTel telemetry."
            : "No external OTel SDK/exporter configuration is proven yet. Security events never become OTel telemetry."}
        />
        <SummaryCard
          icon={DatabaseZap}
          label="Canonical events"
          value={workspace.eventSummary.total}
          detail={workspace.eventSummary.lastEventAt
            ? `Last observed ${new Date(workspace.eventSummary.lastEventAt).toLocaleString()}`
            : "No third-party event has been observed yet."}
        />
        <SummaryCard
          icon={Send}
          label="Governed egress"
          value={workspace.deliverySummary.succeeded}
          detail="ServiceNow, Jira and SIEM deliveries retain receipts. Connector credentials remain references/digests rather than UI-readable secrets."
        />
      </section>

      {message ? (
        <div className="mt-4 rounded-xl border border-border/70 bg-card/60 px-4 py-3 text-sm">{message}</div>
      ) : null}

      <section className="mt-4 overflow-hidden rounded-2xl border border-border/70 bg-card/58">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border/60 p-4 sm:p-5">
          <div>
            <h2 className="text-sm font-semibold">Connector control plane</h2>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              Enablement, polling and credentials are explicit. Inbound push connectors authenticate with a one-time token whose SHA-256 digest is stored.
            </p>
          </div>
          <StatusLabel tone={workspace.connectors.some((item) => item.health === "error") ? "danger" : "success"}>
            {workspace.connectors.filter((item) => item.state === "enabled").length} enabled
          </StatusLabel>
        </div>
        {workspace.connectors.length ? (
          <DataTable<(typeof workspace.connectors)[number]>
            ariaLabel="Connector control plane"
            columns={[
              { key: "connector", header: "Connector", cell: (connector) => <><strong>{connector.name}</strong><div className="text-xs text-muted-foreground">{connector.mappingProfile}</div></> },
              { key: "kind", header: "Kind", cell: (connector) => connector.kind },
              { key: "transport", header: "Transport", cell: (connector) => connector.transport },
              { key: "state", header: "State", cell: (connector) => <StatusLabel tone={connector.state === "enabled" ? "success" : "info"}>{connector.state}</StatusLabel> },
              { key: "health", header: "Health", cell: (connector) => <StatusLabel tone={healthTone(connector.health)}>{connector.health.replaceAll("_", " ")}</StatusLabel> },
              { key: "events", header: "Events", cell: (connector) => connector.eventsIngested },
              { key: "lastSuccess", header: "Last success", cell: (connector) => connector.lastSuccessAt ? new Date(connector.lastSuccessAt).toLocaleString() : "Not observed" },
              ...(canManage ? [{ key: "actions", header: "Actions", cell: (connector: IntegrationWorkspace["connectors"][number]) => <div className="flex gap-2">
                {connector.transport === "poll" && connector.state === "enabled" ? <button className="rounded-lg border border-border px-2 py-1 text-xs" disabled={pending} onClick={(event) => { event.stopPropagation(); void act(() => runIntegrationAction(connector.id, { action: "sync", expectedVersion: connector.version, reason: "Manual synchronization requested from Data Fabric workspace." })); }}><RefreshCw className="mr-1 inline size-3" />Sync</button> : null}
                <button className="rounded-lg border border-border px-2 py-1 text-xs" disabled={pending} onClick={(event) => { event.stopPropagation(); void act(() => runIntegrationAction(connector.id, { action: connector.state === "enabled" ? "disable" : "enable", expectedVersion: connector.version, reason: "Connector lifecycle changed from Data Fabric workspace." })); }}>{connector.state === "enabled" ? "Disable" : "Enable"}</button>
              </div> }] : []),
            ]}
            density="compact"
            getRowKey={(connector) => connector.id}
            rows={workspace.connectors}
            showFieldbar={false}
          />
        ) : (
          <div className="p-4 sm:p-5">
            <DataState
              state="not-configured"
              title="No integration connector configured"
              description="Add only providers the organization operates. Third-party evidence can be ingested without replacing the endpoint sensor."
            />
          </div>
        )}
      </section>

      {canManage ? (
        <section className="mt-4 rounded-2xl border border-border/70 bg-card/58 p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <span className="grid size-9 place-items-center rounded-xl border border-primary/15 bg-primary/[.06] text-primary"><Plus className="size-4" /></span>
            <div>
              <h2 className="text-sm font-semibold">Add connector</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Secrets use <code>env:VARIABLE</code> or an external reference. Inbound tokens are one-time values; only their digest is persisted.
              </p>
            </div>
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <label className="text-xs">Template
              <select
                className="mt-1 w-full rounded-lg border border-border bg-background p-2"
                value={selectedKind}
                onChange={(event) => {
                  const kind = event.target.value as IntegrationKind;
                  setSelectedKind(kind);
                  const next = workspace.templates.find((item) => item.kind === kind);
                  if (next) {
                    setName(next.label);
                    setMappingProfile(next.mappingProfiles[0] ?? "insideer.canonical.webhook");
                    setProviderSetting("");
                    setBaseUrl("");
                    setSecretRef("");
                    setWebhookToken("");
                  }
                }}
              >
                {workspace.templates.map((item) => <option key={item.kind} value={item.kind}>{item.label}</option>)}
              </select>
            </label>
            <label className="text-xs">Name
              <input className="mt-1 w-full rounded-lg border border-border bg-background p-2" value={name} onChange={(event) => setName(event.target.value)} />
            </label>
            <label className="text-xs">Mapping profile
              <select className="mt-1 w-full rounded-lg border border-border bg-background p-2" value={mappingProfile} onChange={(event) => setMappingProfile(event.target.value)}>
                {(template?.mappingProfiles ?? []).map((profile) => <option key={profile} value={profile}>{profile}</option>)}
              </select>
            </label>
            <label className="text-xs">Base URL
              <input className="mt-1 w-full rounded-lg border border-border bg-background p-2" placeholder="https://provider.example" value={baseUrl} onChange={(event) => setBaseUrl(event.target.value)} />
            </label>
            <label className="text-xs">Secret reference
              <input className="mt-1 w-full rounded-lg border border-border bg-background p-2" placeholder="env:PROVIDER_TOKEN" value={secretRef} onChange={(event) => setSecretRef(event.target.value)} />
            </label>
            <label className="text-xs">Inbound token
              <input type="password" autoComplete="new-password" className="mt-1 w-full rounded-lg border border-border bg-background p-2" placeholder="one-time token" value={webhookToken} onChange={(event) => setWebhookToken(event.target.value)} />
            </label>
            {selectedKind === "jira" || selectedKind === "servicenow" || selectedKind === "google_workspace" ? (
              <label className="text-xs">{selectedKind === "jira" ? "Jira project key" : selectedKind === "servicenow" ? "ServiceNow table" : "Google application"}
                <input className="mt-1 w-full rounded-lg border border-border bg-background p-2" placeholder={selectedKind === "jira" ? "SEC" : selectedKind === "servicenow" ? "incident" : "admin"} value={providerSetting} onChange={(event) => setProviderSetting(event.target.value)} />
              </label>
            ) : null}
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground"><Cable className="mr-1 inline size-3" />{template?.description}</p>
            <button disabled={pending || !name.trim()} onClick={create} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">Create connector</button>
          </div>
        </section>
      ) : null}

      <section className="mt-4 grid gap-4 xl:grid-cols-2">
        <article className="rounded-2xl border border-border/70 bg-card/58 p-4 sm:p-5">
          <h2 className="text-sm font-semibold">24h event distribution</h2>
          {workspace.eventSummary.byKind.length ? (
            <div className="mt-3 space-y-2">
              {workspace.eventSummary.byKind.map((item) => (
                <div key={item.kind} className="flex items-center justify-between rounded-lg border border-border/60 px-3 py-2 text-xs">
                  <span>{item.kind.replaceAll("_", " ")}</span><strong>{item.count}</strong>
                </div>
              ))}
            </div>
          ) : (
            <DataState compact state="no-data-window" title="No canonical events observed" description="No third-party event was ingested in the window; this does not prove connected systems had zero security activity." />
          )}
        </article>
        <article className="rounded-2xl border border-border/70 bg-card/58 p-4 sm:p-5">
          <h2 className="text-sm font-semibold">Trust boundaries</h2>
          <div className="mt-3 space-y-2 text-xs leading-5 text-muted-foreground">
            <p><strong className="text-foreground">OCSF:</strong> security-event classification, normalization and export mapping.</p>
            <p><strong className="text-foreground">OpenTelemetry:</strong> platform/application traces, metrics and logs only.</p>
            <p><strong className="text-foreground">Syslog:</strong> HTTPS collector gateway; the Next.js process does not pretend to be a UDP/TCP syslog daemon.</p>
            <p><strong className="text-foreground">Raw payloads:</strong> hash-only by default; selected fields are bounded and sensitive-key filtered.</p>
          </div>
        </article>
      </section>
    </PageContainer>
  );
}
