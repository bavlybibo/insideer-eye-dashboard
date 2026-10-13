"use client";

import { AppWindow, Fingerprint, Network } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { StatusLabel } from "@/components/ui/badge";
import { DataState } from "@/components/ui/data-state";
import { DataTable } from "@/components/ui/data-table";

export type ApplicationInventoryItem = {
  name: string;
  running: boolean;
  devices: number;
  users: number;
  networkPaths: number;
  elevatedSignals: number;
  privilegedObserved: boolean;
  foregroundObserved: boolean;
  signatureStatus?: string;
  publisher?: string;
  sha256?: string;
  lastSeenAt: string;
  observedPeople: Array<{
    endpointKey: string;
    id?: string;
    label: string;
    authority?: "iam" | "endpoint_only";
  }>;
};

export function ApplicationInventoryWorkspace({
  applications,
  availability,
}: {
  applications: ApplicationInventoryItem[];
  availability: { state: "not-collected" | "no-data-window"; title: string; description: string } | null;
}) {
  const [selectedName, setSelectedName] = useState(applications[0]?.name ?? "");
  const selected = applications.find((item) => item.name === selectedName) ?? applications[0];
  return (
    <div className="application-inventory-workspace">
      <DataTable<ApplicationInventoryItem>
        ariaLabel="Observed executable inventory"
        columns={[
          {
            key: "application",
            header: "Application",
            cell: (item) => (
              <Link
                className="soc-table-primary"
                href={`/applications/${encodeURIComponent(item.name)}`}
                onClick={(event) => event.stopPropagation()}
              >
                <strong>
                  <AppWindow />
                  {item.name}
                </strong>
                <span>{item.publisher ?? "Publisher not observed"}</span>
              </Link>
            ),
          },
          {
            key: "runtime",
            header: "Runtime",
            cell: (item) => (
              <StatusLabel tone={item.running ? "success" : "neutral"}>
                {item.running ? "running" : "stopped"}
              </StatusLabel>
            ),
          },
          {
            key: "signature",
            header: "Publisher / signature",
            cell: (item) => (
              <>
                <strong>{item.signatureStatus ?? "Unknown"}</strong>
                <span className="soc-table-muted block">{item.publisher ?? "Not observed"}</span>
              </>
            ),
          },
          {
            key: "hash",
            header: "Hash",
            cell: (item) => (item.sha256 ? `${item.sha256.slice(0, 12)}…` : "Not observed"),
          },
          {
            key: "reach",
            header: "Users / devices",
            cell: (item) => (
              <span>
                <strong>
                  {item.users} / {item.devices}
                </strong>
                <span className="soc-table-muted block">
                  {item.observedPeople.map((person) => person.label).join(", ") || "No user observed"}
                </span>
              </span>
            ),
          },
          {
            key: "network",
            header: "Network paths",
            cell: (item) => (
              <span className="directory-signal">
                <Network />
                {item.networkPaths}
              </span>
            ),
          },
          {
            key: "foreground",
            header: "Foreground",
            cell: (item) =>
              item.foregroundObserved ? (
                <StatusLabel tone="info">observed</StatusLabel>
              ) : (
                <StatusLabel tone="neutral">not observed</StatusLabel>
              ),
          },
          {
            key: "signals",
            header: "Signals",
            cell: (item) => (
              <StatusLabel tone={item.elevatedSignals ? "warning" : "neutral"}>{item.elevatedSignals}</StatusLabel>
            ),
          },
          { key: "last", header: "Last observed", cell: (item) => new Date(item.lastSeenAt).toLocaleString() },
        ]}
        density="dense"
        emptyState={
          availability ? (
            <DataState state={availability.state} title={availability.title} description={availability.description} />
          ) : undefined
        }
        getRowKey={(item) => item.name}
        onRowClick={(item) => setSelectedName(item.name)}
        rowAriaSelected={(item) => item.name === selected?.name}
        rowClassName={(item) => (item.name === selected?.name ? "is-selected" : undefined)}
        rows={applications}
        showFieldbar={false}
      />
      {selected ? (
        <aside className="directory-selection-rail" aria-live="polite">
          <header>
            <span>
              <AppWindow />
            </span>
            <div>
              <strong>{selected.name}</strong>
              <small>{selected.running ? "Runtime observed" : "Last observed process is stopped"}</small>
            </div>
            <StatusLabel tone={selected.elevatedSignals ? "warning" : "success"}>
              {selected.elevatedSignals} signals
            </StatusLabel>
          </header>
          <dl>
            <div>
              <dt>Binary trust</dt>
              <dd>
                {selected.signatureStatus ?? "Signature not observed"} ·{" "}
                {selected.sha256 ? "hash observed" : "hash unavailable"}
              </dd>
            </div>
            <div>
              <dt>Reach</dt>
              <dd>
                {selected.users} users · {selected.devices} devices
              </dd>
            </div>
            <div>
              <dt>Observed people</dt>
              <dd className="flex flex-wrap gap-2">
                {selected.observedPeople.length
                  ? selected.observedPeople.map((person) =>
                      person.id ? (
                        <Link
                          className="text-primary"
                          href={`/users/${encodeURIComponent(person.id)}`}
                          key={person.endpointKey}
                        >
                          {person.label}
                        </Link>
                      ) : (
                        <span key={person.endpointKey}>{person.label}</span>
                      ),
                    )
                  : "No user observed"}
              </dd>
            </div>
            <div>
              <dt>Exposure</dt>
              <dd>
                {selected.networkPaths} network paths ·{" "}
                {selected.privilegedObserved ? "privileged context observed" : "no privileged context observed"}
              </dd>
            </div>
          </dl>
          <Link href={`/applications/${encodeURIComponent(selected.name)}`}>
            <Fingerprint /> Open application evidence
          </Link>
        </aside>
      ) : null}
    </div>
  );
}
