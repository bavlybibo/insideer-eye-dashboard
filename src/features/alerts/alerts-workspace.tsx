"use client";

import { AlignJustify, Rows3, Search } from "lucide-react";
import { useMemo, useState, type ChangeEvent } from "react";

import { TruthBar, type ReadinessStatus } from "@/components/experience/security-truth";
import { SavedViewBar, type SavedWorkspaceView } from "@/components/shared/saved-view-bar";
import { StatusLabel } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { AlertsContextRail } from "@/features/alerts/alerts-context-rail";
import { AlertsQueueTable } from "@/features/alerts/alerts-queue-table";
import { formatUtcDateTime } from "@/lib/format";
import type { OperationalAlert, OperationalAlertCenterData, OperationalAlertStatus } from "@/types/operational-alert";

type QueueView = "open" | "critical" | "unassigned" | "investigating" | "recurring" | "resolved" | "all";
type DetectionQueueViewState = { query: string; view: QueueView };

const recommendedDetectionViews: Array<SavedWorkspaceView<DetectionQueueViewState>> = [
  { id: "detections-open", name: "Open detections", state: { query: "", view: "open" }, system: true },
  { id: "detections-critical", name: "Critical now", state: { query: "", view: "critical" }, system: true },
  { id: "detections-unassigned", name: "Unassigned", state: { query: "", view: "unassigned" }, system: true },
  { id: "detections-recurring", name: "Recurring", state: { query: "", view: "recurring" }, system: true },
];

function matchesView(alert: OperationalAlert, view: QueueView) {
  if (view === "all") return true;
  if (view === "open") return !["resolved", "suppressed"].includes(alert.status);
  if (view === "critical") return alert.severity === "critical" && alert.status !== "resolved";
  if (view === "unassigned") return !alert.ownerId && !["resolved", "suppressed"].includes(alert.status);
  if (view === "investigating") return alert.status === "investigating";
  if (view === "recurring") return alert.occurrenceCount > 1 && alert.status !== "resolved";
  return alert.status === "resolved";
}

export function AlertsWorkspace({
  initialData,
  canManage,
  operatorId,
}: {
  initialData: OperationalAlertCenterData;
  canManage: boolean;
  operatorId: string;
}) {
  const [alerts, setAlerts] = useState(initialData.alerts);
  const [selected, setSelected] = useState(alerts[0]?.fingerprint);
  const [query, setQuery] = useState("");
  const [view, setView] = useState<QueueView>("open");
  const [notice, setNotice] = useState("");
  const [note, setNote] = useState("");
  const [density, setDensity] = useState<"comfortable" | "dense">("dense");

  const visible = useMemo(
    () =>
      alerts.filter((alert) => {
        if (!matchesView(alert, view)) return false;
        const needle = query.trim().toLowerCase();
        if (!needle) return true;
        return [
          alert.title,
          alert.summary,
          alert.userId,
          alert.userDisplayName,
          alert.userCanonicalId,
          alert.deviceId,
          alert.processName,
          alert.destination,
          alert.ownerId,
          alert.incidentId,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(needle);
      }),
    [alerts, query, view],
  );

  const current = alerts.find((alert) => alert.fingerprint === selected) ?? visible[0];
  const structured = alerts.filter((alert) => Boolean(alert.detectionEvidence)).length;
  const degraded = alerts.filter(
    (alert) => alert.detectionEvidence && alert.detectionEvidence.providerState !== "active",
  ).length;
  const incomplete = alerts.filter(
    (alert) => alert.detectionEvidence && alert.detectionEvidence.completeness !== "complete",
  ).length;
  const ready = alerts.filter((alert) => alert.responseState === "available").length;
  const readinessStatus: ReadinessStatus = !current?.detectionEvidence
    ? "UNVERIFIED"
    : current.detectionEvidence.integrityState !== "verified"
      ? "UNVERIFIED"
      : current.responseState === "available"
        ? "READY"
        : current.responseState === "approval_pending"
          ? "APPROVAL REQUIRED"
          : "BLOCKED";

  async function changeStatus(alert: OperationalAlert, status: OperationalAlertStatus) {
    const response = await fetch(`/api/alerts/${encodeURIComponent(alert.fingerprint)}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        status,
        ownerId: status === "investigating" ? operatorId : undefined,
        note: note.trim() || undefined,
        suppressedUntil: status === "suppressed" ? new Date(Date.now() + 86_400_000).toISOString() : undefined,
      }),
    });
    const payload = await response.json();
    if (!response.ok) return setNotice(payload?.error?.message ?? "Detection update failed.");
    setAlerts((items) =>
      items.map((item) =>
        item.fingerprint === alert.fingerprint
          ? {
              ...item,
              status,
              ownerId: status === "investigating" ? operatorId : item.ownerId,
              note: note.trim() || item.note,
            }
          : item,
      ),
    );
    setNotice(`Detection marked ${status}.`);
  }

  const views: Array<{ id: QueueView; label: string; count: number }> = [
    { id: "open", label: "Open", count: alerts.filter((item) => matchesView(item, "open")).length },
    { id: "critical", label: "Critical", count: alerts.filter((item) => matchesView(item, "critical")).length },
    { id: "unassigned", label: "Unassigned", count: alerts.filter((item) => matchesView(item, "unassigned")).length },
    {
      id: "investigating",
      label: "Investigating",
      count: alerts.filter((item) => matchesView(item, "investigating")).length,
    },
    { id: "recurring", label: "Recurring", count: alerts.filter((item) => matchesView(item, "recurring")).length },
    { id: "resolved", label: "Resolved", count: alerts.filter((item) => matchesView(item, "resolved")).length },
    { id: "all", label: "All", count: alerts.length },
  ];

  return (
    <div className="soc-detection-workspace">
      <header className="soc-compact-header">
        <div>
          <p className="soc-compact-eyebrow">SOC · Triage cockpit</p>
          <div className="flex flex-wrap items-center gap-3">
            <h1>Detections</h1>
            <StatusLabel
              tone={
                !alerts.length
                  ? "info"
                  : alerts.every((alert) => alert.truthState === "provider_observed")
                    ? "success"
                    : "warning"
              }
            >
              {!alerts.length
                ? "0 observed"
                : alerts.every((alert) => alert.truthState === "provider_observed")
                  ? "Provider observed"
                  : "Mixed truth states"}
            </StatusLabel>
          </div>
          <p>
            Prioritize deduplicated detections by evidence integrity, completeness, provider truth, and response
            readiness.
          </p>
        </div>
        <div className="soc-header-kpis">
          <span>
            <b>{alerts.filter((item) => matchesView(item, "open")).length}</b> open
          </span>
          <span>
            <b>{alerts.filter((item) => item.severity === "critical" && item.status !== "resolved").length}</b> critical
          </span>
          <span>
            <b>{alerts.filter((item) => item.status === "investigating").length}</b> investigating
          </span>
        </div>
      </header>

      <TruthBar
        label="Detection queue truth"
        items={[
          {
            label: "Structured evidence",
            value: `${structured}/${alerts.length}`,
            state: structured === alerts.length ? "verified" : "warning",
          },
          {
            label: "Provider degradation",
            value: degraded ? `${degraded} affected` : "None observed",
            state: degraded ? "warning" : "verified",
          },
          {
            label: "Incomplete evidence",
            value: incomplete ? `${incomplete} affected` : "None observed",
            state: incomplete ? "warning" : "verified",
          },
          { label: "Response ready", value: `${ready} detections`, state: ready ? "info" : "unavailable" },
          { label: "Queue observed", value: formatUtcDateTime(initialData.generatedAt), state: "info" },
        ]}
      />

      <div className="soc-saved-view-row">
        <SavedViewBar
          currentState={{ query, view }}
          defaultViews={recommendedDetectionViews}
          onApply={(state) => {
            setQuery(state.query);
            setView(state.view);
          }}
          onReset={() => {
            setQuery("");
            setView("open");
          }}
          storageKey="insideer-eye.detections.saved-views"
        />
      </div>
      <div className="soc-queue-toolbar">
        <div className="soc-queue-views" role="group" aria-label="Detection queue views">
          {views.map((item) => (
            <button
              aria-pressed={view === item.id}
              className={view === item.id ? "is-active" : ""}
              key={item.id}
              onClick={() => setView(item.id)}
              type="button"
            >
              {item.label} <span>{item.count}</span>
            </button>
          ))}
        </div>
        <div className="relative min-w-[16rem] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label="Search detections"
            className="h-9 pl-9"
            onChange={(event: ChangeEvent<HTMLInputElement>) => setQuery(event.target.value)}
            placeholder="Search detection, device, user, process, incident…"
            value={query}
          />
        </div>
        <div className="queue-density-control" role="group" aria-label="Detection queue density">
          <button
            aria-pressed={density === "comfortable"}
            onClick={() => setDensity("comfortable")}
            title="Comfortable density"
            type="button"
          >
            <AlignJustify />
            <span>Comfortable</span>
          </button>
          <button
            aria-pressed={density === "dense"}
            onClick={() => setDensity("dense")}
            title="Analyst Dense mode"
            type="button"
          >
            <Rows3 />
            <span>Analyst Dense</span>
          </button>
        </div>
      </div>

      <div className="soc-detection-layout">
        <AlertsQueueTable
          alerts={alerts}
          current={current}
          density={density}
          onSelect={setSelected}
          referenceTime={initialData.generatedAt}
          visible={visible}
        />
        <AlertsContextRail
          canManage={canManage}
          current={current}
          note={note}
          notice={notice}
          onNoteChange={setNote}
          onStatusChange={(alert, status) => void changeStatus(alert, status)}
          readinessStatus={readinessStatus}
        />
      </div>
    </div>
  );
}
