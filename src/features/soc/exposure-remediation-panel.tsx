"use client";

import { CalendarClock, ShieldAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, type KeyboardEvent } from "react";

import { ElasticWorkspace } from "@/components/layout/elastic-workspace";
import { StatusLabel } from "@/components/ui/badge";
import { DataState } from "@/components/ui/data-state";
import { DataTable } from "@/components/ui/data-table";
import { exposurePriorityTone, formatExposurePercent } from "@/features/soc/exposure-display";
import { ExposureSelectionPanel } from "@/features/soc/exposure-selection-panel";
import type { ExposureBacklogItem, ExposureRemediationWorkspace } from "@/types/exposure-remediation";

function localDate(value?: string) {
  return value ? new Date(value).toISOString().slice(0, 16) : "";
}

export function ExposureRemediationPanel({
  workspace,
  canManage,
  canApprove,
}: {
  workspace: ExposureRemediationWorkspace;
  canManage: boolean;
  canApprove: boolean;
}) {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState(workspace.backlog[0]?.cveId ?? "");
  const selected = useMemo(
    () => workspace.backlog.find((item) => item.cveId === selectedId) ?? workspace.backlog[0],
    [workspace.backlog, selectedId],
  );
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [reason, setReason] = useState("Prioritize and govern remediation using current exposure evidence.");
  const [ownerId, setOwnerId] = useState(selected?.objective?.ownerId ?? workspace.owners[0]?.id ?? "");
  const [dueAt, setDueAt] = useState(localDate(selected?.objective?.dueAt));
  const [windowStart, setWindowStart] = useState(localDate(selected?.objective?.maintenanceWindow?.startAt));
  const [windowEnd, setWindowEnd] = useState(localDate(selected?.objective?.maintenanceWindow?.endAt));
  const [controlState, setControlState] = useState<"unknown" | "none" | "partial" | "strong">(
    selected?.objective?.controlState ?? "unknown",
  );
  const [control, setControl] = useState(selected?.objective?.compensatingControl ?? "");
  const [exceptionUntil, setExceptionUntil] = useState("");
  const [patchId, setPatchId] = useState(selected?.patchCandidates[0]?.id ?? "");

  async function mutate(url: string, body: Record<string, unknown>) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload?.error?.message ?? payload?.message ?? "Request failed.");
      setMessage(payload?.message ?? "Saved.");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Request failed.");
    } finally {
      setBusy(false);
    }
  }

  function selectItem(item: ExposureBacklogItem) {
    setSelectedId(item.cveId);
    setOwnerId(item.objective?.ownerId ?? workspace.owners[0]?.id ?? "");
    setDueAt(localDate(item.objective?.dueAt));
    setWindowStart(localDate(item.objective?.maintenanceWindow?.startAt));
    setWindowEnd(localDate(item.objective?.maintenanceWindow?.endAt));
    setControlState(item.objective?.controlState ?? "unknown");
    setControl(item.objective?.compensatingControl ?? "");
    setPatchId(item.patchCandidates[0]?.id ?? "");
    setMessage("");
  }

  function moveSelection(event: KeyboardEvent<HTMLElement>) {
    if (!workspace.backlog.length || !["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
    const target = event.target as HTMLElement;
    if (target.matches("input, textarea, select, button, a, [contenteditable='true']")) return;
    event.preventDefault();
    const current = Math.max(
      0,
      workspace.backlog.findIndex((item) => item.cveId === selected?.cveId),
    );
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? workspace.backlog.length - 1
          : event.key === "ArrowDown"
            ? Math.min(workspace.backlog.length - 1, current + 1)
            : Math.max(0, current - 1);
    const item = workspace.backlog[next];
    if (item) selectItem(item);
  }

  async function openObjective() {
    if (!selected) return;
    await mutate("/api/soc/exposure/remediation/objectives", {
      cveId: selected.cveId,
      ownerId: ownerId || undefined,
      reason,
    });
  }

  async function objectiveAction(action: string, extra: Record<string, unknown> = {}) {
    if (!selected?.objective) return;
    await mutate(`/api/soc/exposure/remediation/objectives/${encodeURIComponent(selected.objective.id)}/actions`, {
      action,
      expectedVersion: selected.objective.version,
      reason,
      ...extra,
    });
  }

  return (
    <section className="soc-focused-panel exposure-planner" onKeyDown={moveSelection} tabIndex={0}>
      <div className="soc-focused-panel-title">
        <span>
          <ShieldAlert /> Exposure remediation backlog
        </span>
        <StatusLabel tone={workspace.summary.confirmedKev ? "danger" : "info"}>
          {workspace.summary.confirmedKev} KEV confirmed
        </StatusLabel>
      </div>
      <div className="entity-exposure-summary-grid">
        <div>
          <span>Prioritized CVEs</span>
          <strong>{workspace.summary.prioritizedCves}</strong>
          <small>Exact applicability only</small>
        </div>
        <div>
          <span>Affected endpoints</span>
          <strong>{workspace.summary.affectedEndpoints}</strong>
          <small>Current assessment evidence</small>
        </div>
        <div>
          <span>Overdue objectives</span>
          <strong>{workspace.summary.overdueObjectives}</strong>
          <small>Governance SLA</small>
        </div>
      </div>
      <ElasticWorkspace
        ariaLabel="Exposure table and selected remediation detail"
        className="exposure-master-detail-grid mt-4"
        variant="table-detail"
      >
        <div className="exposure-backlog-scroll">
          <DataTable<(typeof workspace.backlog)[number]>
            ariaLabel="Exposure remediation backlog"
            columns={[
              {
                key: "cve",
                header: "CVE",
                cell: (item) => (
                  <>
                    <strong>{item.cveId}</strong>
                    <span className="soc-table-muted block">{item.severity}</span>
                  </>
                ),
              },
              {
                key: "priority",
                header: "Priority",
                cell: (item) => (
                  <StatusLabel tone={exposurePriorityTone(item.priority.score)}>{item.priority.score}</StatusLabel>
                ),
              },
              {
                key: "exploit",
                header: "Exploit evidence",
                cell: (item) =>
                  item.knownExploited ? (
                    <StatusLabel tone="danger">CISA KEV</StatusLabel>
                  ) : (
                    <span>{item.kevStatus.replaceAll("_", " ")}</span>
                  ),
              },
              {
                key: "epss",
                header: "EPSS probability",
                cell: (item) => (
                  <>
                    <strong>{formatExposurePercent(item.epssProbability)}</strong>
                    <span className="soc-table-muted block">{item.epssStatus}</span>
                  </>
                ),
              },
              { key: "affected", header: "Affected", cell: (item) => item.affectedEndpointCount },
              { key: "tier", header: "Tier 0/1", cell: (item) => item.criticalEndpointCount },
              { key: "reachability", header: "Reachability", cell: (item) => item.reachability.replaceAll("_", " ") },
              {
                key: "patch",
                header: "Patch",
                cell: (item) => (
                  <StatusLabel tone={item.actionability === "ready" ? "success" : "warning"}>
                    {item.actionability.replaceAll("_", " ")}
                  </StatusLabel>
                ),
              },
              {
                key: "objective",
                header: "Objective",
                cell: (item) =>
                  item.objective ? (
                    <>
                      <strong>
                        {item.objective.state.replaceAll("_", " ")}
                        {item.objective.exceptionExpired ? " · exception expired" : ""}
                      </strong>
                      <span className="soc-table-muted block">
                        due {new Date(item.objective.dueAt).toLocaleString()}
                      </span>
                    </>
                  ) : (
                    <span>Not opened</span>
                  ),
              },
            ]}
            density="compact"
            emptyState={
              <DataState
                compact
                state="no-data-window"
                title="No applicable exposure evidence"
                description="No provider-backed applicable CVE record is represented in the current scope. Do not interpret this as zero exposure."
              />
            }
            getRowKey={(item) => item.cveId}
            onRowClick={selectItem}
            rowAriaSelected={(item) => item.cveId === selected?.cveId}
            rowClassName={(item) => (item.cveId === selected?.cveId ? "bg-primary/5" : "cursor-pointer")}
            rows={workspace.backlog}
            showFieldbar={false}
          />
        </div>

        {selected ? (
          <ExposureSelectionPanel
            selected={selected}
            workspace={workspace}
            canManage={canManage}
            canApprove={canApprove}
            busy={busy}
            message={message}
            ownerId={ownerId}
            dueAt={dueAt}
            windowStart={windowStart}
            windowEnd={windowEnd}
            controlState={controlState}
            control={control}
            exceptionUntil={exceptionUntil}
            patchId={patchId}
            reason={reason}
            setOwnerId={setOwnerId}
            setDueAt={setDueAt}
            setWindowStart={setWindowStart}
            setWindowEnd={setWindowEnd}
            setControlState={setControlState}
            setControl={setControl}
            setExceptionUntil={setExceptionUntil}
            setPatchId={setPatchId}
            setReason={setReason}
            openObjective={openObjective}
            objectiveAction={objectiveAction}
          />
        ) : null}
      </ElasticWorkspace>
      <div className="mt-4 flex items-start gap-2 rounded-lg border border-border/50 p-3 text-sm text-muted-foreground">
        <CalendarClock className="mt-0.5 size-4 shrink-0" />
        <p>
          Priority is contextual. CISA KEV confirmation creates a local urgency floor; EPSS remains a probability
          forecast. Patch availability is actionability, never a reason to lower exposure priority.
        </p>
      </div>
    </section>
  );
}
