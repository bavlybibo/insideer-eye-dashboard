"use client";

import { MonitorDot, ShieldAlert, Usb } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { StatusLabel } from "@/components/ui/badge";
import { DataState } from "@/components/ui/data-state";
import { DataTable } from "@/components/ui/data-table";
import type { DirectoryUser } from "@/types/user-management";

function riskTone(score: number) {
  return score >= 75 ? ("danger" as const) : score >= 50 ? ("warning" as const) : ("success" as const);
}

function hasBehaviorEvidence(user: DirectoryUser) {
  return (user.behaviorAssessment?.sampleSize ?? 0) > 0 && (user.behaviorAssessment?.dataCompleteness ?? 0) > 0;
}

export function UserDirectoryWorkspace({ users }: { users: DirectoryUser[] }) {
  const [selectedId, setSelectedId] = useState(users[0]?.id ?? "");
  const selected = users.find((user) => user.id === selectedId) ?? users[0];
  return (
    <div className="user-directory-workspace">
      <DataTable<DirectoryUser>
        ariaLabel="Live people directory"
        columns={[
          {
            key: "person",
            header: "Person",
            cell: (user) => (
              <Link
                className="soc-table-primary"
                href={`/users/${encodeURIComponent(user.id)}`}
                onClick={(event) => event.stopPropagation()}
              >
                <strong>{user.name}</strong>
                <span>{user.email}</span>
              </Link>
            ),
          },
          {
            key: "department",
            header: "Department",
            cell: (user) => (
              <>
                <strong>{user.department}</strong>
                <span className="soc-table-muted block">{user.title}</span>
              </>
            ),
          },
          {
            key: "risk",
            header: "Context score",
            cell: (user) => (
              <StatusLabel tone={hasBehaviorEvidence(user) ? riskTone(user.riskScore) : "neutral"}>
                {hasBehaviorEvidence(user) ? user.riskScore : "Not assessed"}
              </StatusLabel>
            ),
          },
          { key: "devices", header: "Devices", cell: (user) => user.devices.length },
          { key: "alerts", header: "Alerts", cell: (user) => user.endpointActivity?.counts.alerts ?? 0 },
          {
            key: "foreground",
            header: "Foreground truth",
            cell: (user) =>
              user.endpointActivity?.foregroundApplication ? (
                <span className="directory-signal">
                  <MonitorDot />
                  {user.endpointActivity.foregroundApplication.processName}
                </span>
              ) : (
                <StatusLabel tone="neutral">Not observed</StatusLabel>
              ),
          },
          {
            key: "usb",
            header: "USB",
            cell: (user) => (
              <span className="directory-signal">
                <Usb />
                {user.endpointActivity?.counts.connectedUsbDevices ?? 0}
              </span>
            ),
          },
          { key: "last", header: "Last observed", cell: (user) => user.lastActivity },
        ]}
        density="dense"
        emptyState={
          <DataState
            state="not-collected"
            title="Identity data not collected"
            description="No endpoint identity has been observed in the current scope."
          />
        }
        getRowKey={(user) => user.id}
        onRowClick={(user) => setSelectedId(user.id)}
        rowAriaSelected={(user) => user.id === selected?.id}
        rowClassName={(user) => (user.id === selected?.id ? "is-selected" : undefined)}
        rows={users}
        showFieldbar={false}
      />
      {selected ? (
        <aside className="directory-selection-rail" aria-live="polite">
          <header>
            <span>{selected.initials}</span>
            <div>
              <strong>{selected.name}</strong>
              <small>
                {selected.identityContext?.authority === "iam" ? "IAM authoritative" : "Endpoint-only identity"}
              </small>
            </div>
            <StatusLabel tone={hasBehaviorEvidence(selected) ? riskTone(selected.riskScore) : "neutral"}>
              {hasBehaviorEvidence(selected) ? selected.riskLevel : "Not assessed"}
            </StatusLabel>
          </header>
          <dl>
            <div>
              <dt>Endpoint sessions</dt>
              <dd>
                {selected.devices.length} devices · {selected.endpointActivity?.counts.activeProcesses ?? 0} active
                processes
              </dd>
            </div>
            <div>
              <dt>Foreground</dt>
              <dd>
                {selected.endpointActivity?.foregroundApplication?.processName ?? "Not observed in current evidence"}
              </dd>
            </div>
            <div>
              <dt>Security context</dt>
              <dd>
                {selected.endpointActivity?.counts.alerts ?? 0} alerts ·{" "}
                {selected.endpointActivity?.counts.networkConnections ?? 0} connections
              </dd>
            </div>
            <div>
              <dt>Support</dt>
              <dd>
                {selected.supportSummary?.openTickets ?? 0} open requests ·{" "}
                {selected.supportSummary?.activeRemoteSessions ?? 0} attended sessions
              </dd>
            </div>
          </dl>
          <Link href={`/users/${encodeURIComponent(selected.id)}`}>
            <ShieldAlert /> Open person investigation
          </Link>
        </aside>
      ) : null}
    </div>
  );
}
