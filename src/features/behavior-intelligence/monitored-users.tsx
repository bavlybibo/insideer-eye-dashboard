"use client";

import Link from "next/link";
import { useState } from "react";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import type { BehaviorWorkspaceView } from "@/types/behavior-intelligence";
import { analysisDecision, analysisEndpoints, analysisInterval } from "./presentation";
import { utcTime } from "./source-readiness";
import { input, panel, score, Tag, label } from "./workspace-presentation";

export function BehaviorMonitoredUsers({
  data,
  selectedUserId,
  endpointId,
  onSelect,
}: {
  data?: BehaviorWorkspaceView;
  selectedUserId: string;
  endpointId: string;
  onSelect: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const available = data?.status === "available";
  const ids = available
    ? [
        ...new Set([
          ...data.bindings.map((binding) => binding.user_id),
          ...data.analyses
            .filter((row) => ["native_telemetry", "experimental_native_window"].includes(row.record.provenance ?? ""))
            .map((row) => row.user_id),
          ...(data.coverage ?? []).map((row) => row.userId),
        ]),
      ].sort()
    : [];
  const users = ids
    .map((id) => {
      const bindings = data?.bindings.filter((binding) => binding.user_id === id) ?? [];
      const analyses = (data?.analyses.filter((row) => row.user_id === id) ?? []).toSorted((a, b) =>
        b.updated_at.localeCompare(a.updated_at),
      );
      const coverage = data?.coverage?.filter((row) => row.userId === id);
      const actors = data?.actors?.filter((actor) =>
        bindings.some((binding) => binding.device_id === actor.deviceId && binding.local_actor === actor.localActor),
      );
      const devices = [
        ...new Set([
          ...bindings.map((binding) => binding.device_id),
          ...analyses.flatMap(analysisEndpoints),
          ...(coverage ?? []).map((row) => row.deviceId),
        ]),
      ];
      const observed = actors
        ?.filter((actor) => Number.isFinite(Date.parse(actor.occurredAt)))
        .toSorted((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt))[0];
      return { id, bindings, analyses, coverage, devices, observed };
    })
    .filter((user) => !endpointId || user.devices.includes(endpointId));
  type User = (typeof users)[number];
  const visible = users.filter((user) =>
    `${user.id} ${user.devices.join(" ")} ${user.bindings.map((b) => b.local_actor).join(" ")}`
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const selected = users.find((user) => user.id === selectedUserId);
  const columns: DataTableColumn<User>[] = [
    {
      key: "user",
      header: "Directory identity",
      priority: "primary",
      cell: (user) => (
        <div>
          <button
            type="button"
            className="break-all text-left font-medium underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-primary"
            aria-pressed={user.id === selectedUserId}
            onClick={() => onSelect(user.id)}
          >
            {user.id}
          </button>
          <p className="mt-1 text-xs text-muted-foreground">
            {user.bindings.length
              ? `${user.bindings.length} verified actor ${user.bindings.length === 1 ? "binding" : "bindings"}`
              : "No verified binding returned"}
          </p>
        </div>
      ),
    },
    {
      key: "source",
      header: "Last attributable observation",
      cell: (user) => (
        <div className="text-xs">
          <p>{user.observed ? utcTime(user.observed.occurredAt) : "Not reported"}</p>
          <p className="mt-1 text-muted-foreground">{user.observed?.provider ?? "No matched observed event"}</p>
        </div>
      ),
    },
    {
      key: "analysis",
      header: "Latest retained analysis",
      cell: (user) => {
        const latest = user.analyses[0];
        return latest ? (
          <div className="max-w-md space-y-1 text-xs">
            <Tag value={latest.state} /> <span className="font-mono">{score(latest.record.prediction?.rawScore)}</span>
            <p>{analysisInterval(latest)}</p>
            <p className="text-muted-foreground">{analysisDecision(latest)}</p>
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">Not analyzed</span>
        );
      },
    },
    {
      key: "devices",
      header: "Sources",
      cell: (user) => (
        <span className="text-xs">
          {user.devices.length} {user.devices.length === 1 ? "endpoint" : "endpoints"}
          <br />
          {user.coverage === undefined ? "Coverage not supplied" : `${user.coverage.length} recent ${user.coverage.length === 1 ? "receipt" : "receipts"}`}
        </span>
      ),
    },
  ];
  return (
    <section className={panel + " space-y-4"} aria-labelledby="behavior-users-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="behavior-users-title" className="font-semibold">
            Monitored & analyzed users
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Verified identities, retained analyses and source intervals in this environment.
          </p>
        </div>
        {selectedUserId ? (
          <button type="button" className="analyst-secondary-button" onClick={() => onSelect("")}>
            Show all users
          </button>
        ) : null}
      </div>
      <label className="block sm:max-w-md">
        <span className="sr-only">Find monitored users</span>
        <input
          type="search"
          className={input}
          placeholder="Find directory user, local actor or endpoint…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      <div className="max-h-[28rem] overflow-auto">
        <DataTable
          density="compact"
          rows={visible}
          columns={columns}
          getRowKey={(row) => row.id}
          getRowLabel={(row) => row.id}
          onRowClick={(row) => onSelect(row.id)}
          rowAriaSelected={(row) => row.id === selectedUserId}
          ariaLabel="Monitored and analyzed users"
          showFieldbar={false}
          emptyState={
            <p className="py-4 text-sm text-muted-foreground">
              {!available
                ? "User evidence is unavailable."
                : users.length
                  ? "No users match this search."
                  : "No directory identities returned. Verify an observed actor below to establish attribution."}
            </p>
          }
        />
      </div>
      {selected ? (
        <div className="space-y-3 border-t border-border pt-4">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <strong className="break-all">{selected.id}</strong>
            <Link className="text-primary underline" href={"/users/" + encodeURIComponent(selected.id)}>
              Open directory user →
            </Link>
            <span className="text-xs text-muted-foreground">Analysis queue filtered to this user</span>
          </div>
          <div className="flex flex-wrap gap-3 text-xs">
            {selected.devices.map((deviceId) => (
              <Link className="break-all underline" key={deviceId} href={"/devices/" + encodeURIComponent(deviceId)}>
                {data?.endpoints.find((endpoint) => endpoint.deviceId === deviceId)?.hostname ?? deviceId} →
              </Link>
            ))}
          </div>
          {selected.bindings.length ? (
            <ul className="space-y-1 text-xs text-muted-foreground">
              {selected.bindings.map((binding) => (
                <li className="break-all" key={JSON.stringify([binding.device_id, binding.local_actor])}>
                  {binding.local_actor} · {binding.device_id} · verified by {binding.verified_by}
                </li>
              ))}
            </ul>
          ) : null}
          <details className="analyst-disclosure" open>
            <summary>
              Recorded observation intervals ·{" "}
              {selected.coverage === undefined ? "not supplied" : selected.coverage.length}
            </summary>
            <div className="max-h-64 space-y-3 overflow-auto text-xs">
              {selected.coverage?.length ? (
                selected.coverage.map((row, index) => (
                  <div
                    className="space-y-1 border-b border-border pb-2"
                    key={JSON.stringify([row.deviceId, row.category, row.startUtc, index])}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <strong>{label(row.category)}</strong>
                      <Tag value={row.state} />
                    </div>
                    <p>
                      {utcTime(row.startUtc)} → {utcTime(row.endUtc)} (end exclusive)
                    </p>
                    <p className="break-all text-muted-foreground">
                      {row.deviceId} · {row.provider ?? "Provider not reported"}
                    </p>
                  </div>
                ))
              ) : (
                <p>No coverage intervals returned for this user.</p>
              )}
            </div>
          </details>
        </div>
      ) : null}
    </section>
  );
}
