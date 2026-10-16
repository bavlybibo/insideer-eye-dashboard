"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, CirclePause, Play, RotateCcw, ShieldCheck } from "lucide-react";

import { StatusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { DataState } from "@/components/ui/data-state";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import type {
  PatchCatalogItem,
  RemediationCampaign,
  RemediationCampaignState,
  RemediationExceptionType,
  RemediationTarget,
  RemediationWorkspace,
} from "@/types/remediation";

type Action =
  | "plan"
  | "approve"
  | "start_next_wave"
  | "pause"
  | "resume"
  | "verify"
  | "retry_failed"
  | "rollback"
  | "cancel";

function stateTone(state: RemediationCampaignState) {
  if (["completed"].includes(state)) return "success" as const;
  if (["failed", "cancelled"].includes(state)) return "danger" as const;
  if (["awaiting_approval", "paused", "verifying"].includes(state)) return "warning" as const;
  if (["deploying", "approved"].includes(state)) return "info" as const;
  return "neutral" as const;
}

function patchTone(patch: PatchCatalogItem) {
  if (!patch.trust.sourceVerified) return "danger" as const;
  if (patch.knownExploited || patch.severity === "critical") return "danger" as const;
  if (patch.severity === "high") return "warning" as const;
  return "info" as const;
}

export function EndpointRemediationClient({
  initialData,
  canManage,
  canApprove,
}: {
  initialData: RemediationWorkspace;
  canManage: boolean;
  canApprove: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [reason, setReason] = useState("Staged remediation change reviewed against current endpoint evidence.");
  const [notice, setNotice] = useState<string>();
  const [selectedCampaignId, setSelectedCampaignId] = useState(initialData.campaigns[0]?.id ?? "");
  const [targets, setTargets] = useState<RemediationTarget[]>([]);
  const [targetTotal, setTargetTotal] = useState(0);
  const [targetLoading, setTargetLoading] = useState(false);
  const [selectedAgentId, setSelectedAgentId] = useState("");
  const [exceptionType, setExceptionType] = useState<RemediationExceptionType>("defer");
  const [exceptionReason, setExceptionReason] = useState("");
  const [exceptionExpiresAt, setExceptionExpiresAt] = useState("");
  const [compensatingControl, setCompensatingControl] = useState("");
  const selectedCampaign = useMemo(
    () => initialData.campaigns.find((campaign) => campaign.id === selectedCampaignId) ?? initialData.campaigns[0],
    [initialData.campaigns, selectedCampaignId],
  );

  useEffect(() => {
    if (!selectedCampaign?.id) {
      setTargets([]);
      setTargetTotal(0);
      return;
    }
    const controller = new AbortController();
    setTargetLoading(true);
    void fetch(`/api/remediation/campaigns/${encodeURIComponent(selectedCampaign.id)}/targets?limit=100`, {
      signal: controller.signal,
    })
      .then(async (response) => {
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result?.error?.message ?? "Campaign targets could not be loaded.");
        const loaded = (result?.data?.targets ?? []) as RemediationTarget[];
        setTargets(loaded);
        setTargetTotal(Number(result?.data?.total ?? loaded.length));
        setSelectedAgentId((current) =>
          loaded.some((target) => target.agentId === current) ? current : (loaded[0]?.agentId ?? ""),
        );
      })
      .catch((error) => {
        if (error?.name !== "AbortError")
          setNotice(error instanceof Error ? error.message : "Campaign targets could not be loaded.");
      })
      .finally(() => setTargetLoading(false));
    return () => controller.abort();
  }, [selectedCampaign?.id, initialData.generatedAt]);

  async function post(url: string, payload: unknown) {
    setNotice(undefined);
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result?.error?.message ?? "Remediation action failed.");
    startTransition(() => router.refresh());
    return result;
  }

  async function createCampaign(patch: PatchCatalogItem & { affectedEndpointCount: number }) {
    try {
      const result = await post("/api/remediation/campaigns", {
        name: `${patch.productName} → ${patch.targetVersion}`,
        patchId: patch.id,
        approvalRequired: true,
        rebootPolicy: { mode: "notify_defer", graceMinutes: 30, deadlineHours: 24, allowOutsideActiveHours: false },
        retryPolicy: { maxAttempts: 3, backoffMinutes: 30 },
        verificationPolicy: {
          strategy: "inventory_version",
          timeoutMinutes: 120,
          minimumWaveSuccessPercent: 95,
          maximumWaveFailurePercent: 5,
        },
      });
      const id = result?.data?.resource?.id as string | undefined;
      if (id) setSelectedCampaignId(id);
      setNotice("Draft campaign created. Plan exact affected endpoints before approval.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Campaign creation failed.");
    }
  }

  async function createException() {
    if (!selectedCampaign || !selectedAgentId) return;
    try {
      await post(`/api/remediation/campaigns/${encodeURIComponent(selectedCampaign.id)}/exceptions`, {
        agentId: selectedAgentId,
        exceptionType,
        reason: exceptionReason,
        expiresAt:
          exceptionType === "defer" && exceptionExpiresAt ? new Date(exceptionExpiresAt).toISOString() : undefined,
        compensatingControl: exceptionType === "risk_acceptance" ? compensatingControl : undefined,
      });
      setExceptionReason("");
      setCompensatingControl("");
      setExceptionExpiresAt("");
      setNotice("Endpoint exception documented against the campaign evidence.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Exception creation failed.");
    }
  }

  async function act(campaign: RemediationCampaign, action: Action) {
    if (!reason.trim()) {
      setNotice("A reason is required for governed remediation actions.");
      return;
    }
    try {
      await post(`/api/remediation/campaigns/${encodeURIComponent(campaign.id)}/actions`, {
        action,
        expectedVersion: campaign.version,
        reason: reason.trim(),
      });
      setNotice(`Campaign action '${action}' accepted.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Campaign action failed.");
    }
  }

  return (
    <div className="mt-4 grid gap-4 2xl:grid-cols-[minmax(0,1.55fr)_minmax(22rem,.75fr)]">
      <div className="space-y-4">
        <section className="overflow-hidden rounded-2xl border border-border/70 bg-card/45">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border/70 p-4 sm:p-5">
            <div>
              <h2 className="text-sm font-semibold">Trusted Patch Catalog</h2>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">
                Windows and third-party metadata are actionable only when exact affected versions are known. Remote
                packages require SHA-256 pinning before approval.
              </p>
            </div>
            <StatusLabel tone="info">{initialData.catalog.length} retained</StatusLabel>
          </div>
          <DataTable<RemediationWorkspace["catalog"][number]>
            ariaLabel="Trusted Patch Catalog"
            columns={[
              {
                key: "patch",
                header: "Patch",
                cell: (patch) => (
                  <>
                    <strong>{patch.productName}</strong>
                    <span className="soc-table-muted block">
                      {patch.vendor} · {patch.providerPatchId}
                    </span>
                  </>
                ),
              },
              { key: "source", header: "Source", cell: (patch) => patch.source.replaceAll("_", " ") },
              {
                key: "target",
                header: "Target",
                cell: (patch) => (
                  <>
                    {patch.targetVersion}
                    <span className="soc-table-muted block">
                      {patch.affectedVersions.length} exact affected version(s)
                    </span>
                  </>
                ),
              },
              {
                key: "risk",
                header: "Risk",
                cell: (patch) => (
                  <StatusLabel tone={patchTone(patch)}>
                    {patch.knownExploited ? "Known exploited" : patch.severity}
                  </StatusLabel>
                ),
              },
              {
                key: "affected",
                header: "Affected",
                cell: (patch) => (
                  <>
                    <strong>{patch.affectedEndpointCount}</strong> endpoints
                  </>
                ),
              },
              { key: "reboot", header: "Reboot", cell: (patch) => patch.rebootRequirement },
              {
                key: "trust",
                header: "Trust",
                cell: (patch) => (
                  <>
                    <StatusLabel tone={patch.trust.sourceVerified ? "success" : "danger"}>
                      {patch.trust.sourceVerified ? "Source verified" : "Untrusted"}
                    </StatusLabel>
                    {patch.trust.packageLocator ? (
                      <span className="soc-table-muted block">
                        {patch.trust.sha256 ? "SHA-256 pinned" : "Missing hash"}
                      </span>
                    ) : null}
                  </>
                ),
              },
              {
                key: "campaign",
                header: "Campaign",
                cell: (patch) => (
                  <Button
                    disabled={!canManage || pending || patch.state !== "available" || !patch.affectedEndpointCount}
                    onClick={(event) => {
                      event.stopPropagation();
                      void createCampaign(patch);
                    }}
                    size="sm"
                    variant="outline"
                  >
                    Create draft
                  </Button>
                ),
              },
            ]}
            density="compact"
            emptyState={
              <DataState
                compact
                state="not-collected"
                title="Patch catalog not collected"
                description="No trusted patch catalog metadata has been imported. This does not mean the fleet is fully patched."
              />
            }
            getRowKey={(patch) => patch.id}
            rows={initialData.catalog}
            showFieldbar={false}
          />
        </section>

        <section className="overflow-hidden rounded-2xl border border-border/70 bg-card/45">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border/70 p-4 sm:p-5">
            <div>
              <h2 className="text-sm font-semibold">Remediation Campaigns</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Approval, provider execution and verification are independent states.
              </p>
            </div>
            <StatusLabel tone="info">{initialData.campaigns.length} campaigns</StatusLabel>
          </div>
          <DataTable<RemediationCampaign>
            ariaLabel="Remediation Campaigns"
            columns={[
              {
                key: "campaign",
                header: "Campaign",
                cell: (campaign) => (
                  <button
                    className="text-left"
                    onClick={(event) => {
                      event.stopPropagation();
                      setSelectedCampaignId(campaign.id);
                    }}
                    type="button"
                  >
                    <strong>{campaign.name}</strong>
                    <span className="soc-table-muted block">
                      v{campaign.version} · {campaign.executionProvider}
                    </span>
                  </button>
                ),
              },
              {
                key: "state",
                header: "State",
                cell: (campaign) => (
                  <StatusLabel tone={stateTone(campaign.state)}>{campaign.state.replaceAll("_", " ")}</StatusLabel>
                ),
              },
              { key: "ring", header: "Current ring", cell: (campaign) => campaign.currentRing ?? "Not started" },
              { key: "targets", header: "Targets", cell: (campaign) => campaign.targetCount },
              { key: "success", header: "Success", cell: (campaign) => campaign.succeededCount },
              { key: "failure", header: "Failure", cell: (campaign) => campaign.failedCount },
              { key: "exceptions", header: "Exceptions", cell: (campaign) => campaign.exceptionCount },
              { key: "updated", header: "Updated", cell: (campaign) => new Date(campaign.updatedAt).toLocaleString() },
            ]}
            density="compact"
            emptyState={
              <DataState
                compact
                state="observed-zero"
                title="0 remediation campaigns"
                description="The campaign source is available and returned zero remediation campaigns."
              />
            }
            getRowKey={(campaign) => campaign.id}
            onRowClick={(campaign) => setSelectedCampaignId(campaign.id)}
            rowAriaSelected={(campaign) => selectedCampaign?.id === campaign.id}
            rowClassName={(campaign) => (selectedCampaign?.id === campaign.id ? "bg-primary/[0.035]" : undefined)}
            rows={initialData.campaigns}
            showFieldbar={false}
          />
        </section>
      </div>

      <aside className="space-y-4 2xl:sticky 2xl:top-[8.6rem] 2xl:self-start">
        <section className="rounded-2xl border border-border/70 bg-card/55 p-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold">Governed campaign control</h2>
            {selectedCampaign ? (
              <StatusLabel tone={stateTone(selectedCampaign.state)}>
                {selectedCampaign.state.replaceAll("_", " ")}
              </StatusLabel>
            ) : null}
          </div>
          {!selectedCampaign ? (
            <p className="mt-3 text-xs text-muted-foreground">Select or create a campaign to manage its lifecycle.</p>
          ) : (
            <>
              <p className="mt-2 text-xs leading-5 text-muted-foreground">
                Actions require a reason and optimistic campaign version. Start is blocked when no trusted execution
                adapter is configured.
              </p>
              <label
                className="mt-4 block text-xs font-semibold uppercase tracking-[0.13em] text-muted-foreground"
                htmlFor="remediation-action-reason"
              >
                Decision reason
              </label>
              <Input
                className="mt-2"
                id="remediation-action-reason"
                onChange={(event) => setReason(event.target.value)}
                value={reason}
              />
              <div className="mt-4 flex flex-wrap gap-2">
                {selectedCampaign.state === "draft" ? (
                  <Button disabled={!canManage || pending} onClick={() => void act(selectedCampaign, "plan")} size="sm">
                    <ShieldCheck /> Plan affected fleet
                  </Button>
                ) : null}
                {selectedCampaign.state === "awaiting_approval" ? (
                  <Button
                    disabled={!canApprove || pending}
                    onClick={() => void act(selectedCampaign, "approve")}
                    size="sm"
                  >
                    <CheckCircle2 /> Approve
                  </Button>
                ) : null}
                {["approved", "deploying"].includes(selectedCampaign.state) ? (
                  <Button
                    disabled={!canManage || pending || !initialData.provider.executionAvailable}
                    onClick={() => void act(selectedCampaign, "start_next_wave")}
                    size="sm"
                  >
                    <Play /> Start next wave
                  </Button>
                ) : null}
                {selectedCampaign.state === "deploying" ? (
                  <Button
                    disabled={!canManage || pending}
                    onClick={() => void act(selectedCampaign, "pause")}
                    size="sm"
                    variant="outline"
                  >
                    <CirclePause /> Pause
                  </Button>
                ) : null}
                {selectedCampaign.state === "paused" ? (
                  <Button
                    disabled={!canManage || pending}
                    onClick={() => void act(selectedCampaign, "resume")}
                    size="sm"
                  >
                    <Play /> Resume
                  </Button>
                ) : null}
                {["deploying", "verifying", "paused"].includes(selectedCampaign.state) ? (
                  <Button
                    disabled={!canManage || pending}
                    onClick={() => void act(selectedCampaign, "verify")}
                    size="sm"
                    variant="outline"
                  >
                    <CheckCircle2 /> Verify inventory
                  </Button>
                ) : null}
                {selectedCampaign.failedCount > 0 ? (
                  <Button
                    disabled={!canManage || pending || !initialData.provider.executionAvailable}
                    onClick={() => void act(selectedCampaign, "retry_failed")}
                    size="sm"
                    variant="outline"
                  >
                    <RotateCcw /> Retry failed
                  </Button>
                ) : null}
                {selectedCampaign.startedAt ? (
                  <Button
                    disabled={!canApprove || pending || !initialData.provider.executionAvailable}
                    onClick={() => void act(selectedCampaign, "rollback")}
                    size="sm"
                    variant="danger"
                  >
                    Rollback
                  </Button>
                ) : null}
              </div>
            </>
          )}
          {notice ? (
            <p
              className="mt-4 rounded-xl border border-border/60 bg-background/35 p-3 text-xs leading-5 text-muted-foreground"
              role="status"
            >
              {notice}
            </p>
          ) : null}
        </section>

        {selectedCampaign ? (
          <section className="rounded-2xl border border-border/70 bg-card/55 p-4">
            <h2 className="text-sm font-semibold">Deployment waves</h2>
            <div className="mt-3 space-y-2">
              {selectedCampaign.waves.map((wave) => (
                <div className="rounded-xl border border-border/60 bg-background/25 p-3" key={wave.id}>
                  <div className="flex items-center justify-between gap-3">
                    <strong className="text-xs capitalize">
                      {wave.ring} · {initialData.rings.find((ring) => ring.id === wave.ring)?.cumulativePercent}%
                    </strong>
                    <StatusLabel
                      tone={
                        wave.state === "completed"
                          ? "success"
                          : wave.state === "failed"
                            ? "danger"
                            : wave.state === "running"
                              ? "info"
                              : "neutral"
                      }
                    >
                      {wave.state}
                    </StatusLabel>
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">
                    {wave.succeededCount}/{wave.targetCount} verified · {wave.failedCount} failed ·{" "}
                    {wave.verificationPendingCount} pending verification
                  </p>
                </div>
              ))}
              {!selectedCampaign.waves.length ? (
                <p className="text-xs text-muted-foreground">Plan the campaign to materialize exact ring cohorts.</p>
              ) : null}
            </div>
          </section>
        ) : null}

        {selectedCampaign && selectedCampaign.waves.length ? (
          <section className="rounded-2xl border border-border/70 bg-card/55 p-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold">Targets & exceptions</h2>
              <span className="text-xs text-muted-foreground">
                {targetLoading ? "Loading…" : `${targets.length}/${targetTotal} shown`}
              </span>
            </div>
            <div className="mt-3 max-h-56 space-y-1 overflow-y-auto pr-1">
              {targets.map((target) => (
                <button
                  className={`w-full rounded-xl border px-3 py-2 text-left text-xs ${selectedAgentId === target.agentId ? "border-primary/35 bg-primary/[0.055]" : "border-border/55 bg-background/20"}`}
                  key={target.agentId}
                  onClick={() => setSelectedAgentId(target.agentId)}
                  type="button"
                >
                  <span className="flex items-center justify-between gap-2">
                    <strong className="truncate">{target.hostname}</strong>
                    <StatusLabel
                      tone={
                        target.state === "succeeded"
                          ? "success"
                          : target.state === "failed"
                            ? "danger"
                            : target.state === "exception"
                              ? "warning"
                              : "neutral"
                      }
                    >
                      {target.state}
                    </StatusLabel>
                  </span>
                  <span className="mt-1 block text-xs text-muted-foreground">
                    {target.ring} · risk {target.riskScore} · {target.criticality}
                  </span>
                </button>
              ))}
              {!targets.length && !targetLoading ? (
                <p className="text-xs text-muted-foreground">No materialized targets are available.</p>
              ) : null}
            </div>
            {canManage && selectedAgentId ? (
              <div className="mt-4 space-y-2 border-t border-border/60 pt-4">
                <p className="text-xs font-semibold uppercase tracking-[0.13em] text-muted-foreground">
                  Document exception
                </p>
                <Select
                  aria-label="Exception type"
                  className="w-full"
                  onChange={(event) => setExceptionType(event.target.value as RemediationExceptionType)}
                  value={exceptionType}
                >
                  <option value="defer">Defer</option>
                  <option value="exclude">Exclude</option>
                  <option value="incompatible">Incompatible</option>
                  <option value="risk_acceptance">Risk acceptance</option>
                </Select>
                <Input
                  aria-label="Exception reason"
                  onChange={(event) => setExceptionReason(event.target.value)}
                  placeholder="Evidence-backed reason"
                  value={exceptionReason}
                />
                {exceptionType === "defer" ? (
                  <Input
                    aria-label="Deferral expiry"
                    onChange={(event) => setExceptionExpiresAt(event.target.value)}
                    type="datetime-local"
                    value={exceptionExpiresAt}
                  />
                ) : null}
                {exceptionType === "risk_acceptance" ? (
                  <Input
                    aria-label="Compensating control"
                    onChange={(event) => setCompensatingControl(event.target.value)}
                    placeholder="Required compensating control"
                    value={compensatingControl}
                  />
                ) : null}
                <Button
                  className="w-full"
                  disabled={
                    pending ||
                    exceptionReason.trim().length < 8 ||
                    (exceptionType === "defer" && !exceptionExpiresAt) ||
                    (exceptionType === "risk_acceptance" && compensatingControl.trim().length < 3)
                  }
                  onClick={() => void createException()}
                  size="sm"
                  variant="outline"
                >
                  Document exception
                </Button>
              </div>
            ) : null}
          </section>
        ) : null}

        <section className="rounded-2xl border border-border/70 bg-card/55 p-4">
          <div className="flex gap-2">
            <AlertTriangle className="mt-0.5 size-4 text-warning" />
            <div>
              <h2 className="text-sm font-semibold">Truth boundary</h2>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">
                A provider “installed” receipt transitions to verification. The default policy requires exact
                target-version inventory evidence before success is recorded.
              </p>
            </div>
          </div>
        </section>
      </aside>
    </div>
  );
}
