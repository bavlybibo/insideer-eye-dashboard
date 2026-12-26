"use client";

import { ArrowRight, Crosshair, Network, RadioTower } from "lucide-react";
import { useMemo, useState, type KeyboardEvent } from "react";

import { StatusLabel } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { LiveNetworkPath } from "@/services/operational-views.service";

export function ProcessDestinationField({ paths }: { paths: LiveNetworkPath[] }) {
  const processes = useMemo(() => {
    const groups = new Map<string, LiveNetworkPath[]>();
    for (const path of paths) {
      const key = JSON.stringify([path.deviceId ?? path.hostname ?? path.id, path.processName]);
      groups.set(key, [...(groups.get(key) ?? []), path]);
    }
    return [...groups.entries()]
      .map(([key, rows]) => ({
        key,
        name: rows[0]!.processName,
        endpoint: rows[0]!.hostname ?? rows[0]!.deviceId ?? "Endpoint not attributed",
        rows,
        elevated: rows.filter((row) => ["high", "critical"].includes(row.severity)).length,
      }))
      .sort((a, b) => b.elevated - a.elevated || b.rows.length - a.rows.length || a.name.localeCompare(b.name));
  }, [paths]);
  const [selectedProcess, setSelectedProcess] = useState(processes[0]?.key ?? "");
  const selectedRows = processes.find((item) => item.key === selectedProcess)?.rows ?? [];
  const [selectedPathId, setSelectedPathId] = useState(selectedRows[0]?.id ?? "");
  const selected = selectedRows.find((item) => item.id === selectedPathId) ?? selectedRows[0];

  function selectProcess(name: string) {
    const rows = processes.find((item) => item.key === name)?.rows ?? [];
    setSelectedProcess(name);
    setSelectedPathId(rows[0]?.id ?? "");
  }

  function move(
    event: KeyboardEvent<HTMLDivElement>,
    values: string[],
    current: string,
    select: (value: string) => void,
  ) {
    if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key) || !values.length) return;
    event.preventDefault();
    const index = Math.max(0, values.indexOf(current));
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? values.length - 1
          : event.key === "ArrowDown"
            ? Math.min(values.length - 1, index + 1)
            : Math.max(0, index - 1);
    select(values[next] ?? values[0]!);
    event.currentTarget.querySelectorAll<HTMLButtonElement>("button")[next]?.focus({ preventScroll: true });
    event.currentTarget.querySelectorAll<HTMLButtonElement>("button")[next]?.scrollIntoView({ block: "nearest" });
  }

  return (
    <section className="network-relationship-field" aria-labelledby="network-field-title">
      <header>
        <div>
          <span>Relationship field</span>
          <h2 id="network-field-title">Process to destination</h2>
          <p>
            Select an endpoint-scoped process group, then inspect a retained socket observation. Shared names do not
            establish a shared process instance.
          </p>
        </div>
        <StatusLabel tone="info">{paths.length} observed relationships</StatusLabel>
      </header>
      <div className="network-field-grid">
        <div
          className="network-field-list"
          role="group"
          aria-label="Network evidence selection"
          onKeyDown={(event) =>
            move(
              event,
              processes.map((item) => item.key),
              selectedProcess,
              selectProcess,
            )
          }
        >
          <div className="network-field-column-title">
            <Network /> Process groups
          </div>
          {processes.map((process) => (
            <button
              aria-pressed={process.key === selectedProcess}
              className={cn(process.key === selectedProcess && "is-selected")}
              key={process.key}
              onClick={() => selectProcess(process.key)}
              type="button"
            >
              <span>
                <strong>{process.name}</strong>
                <small>
                  {process.endpoint} · {process.rows.length} observations
                </small>
              </span>
              {process.elevated ? (
                <StatusLabel tone="warning">{process.elevated} elevated</StatusLabel>
              ) : (
                <ArrowRight />
              )}
            </button>
          ))}
        </div>
        <div
          className="network-field-list"
          role="group"
          aria-label="Network evidence selection"
          onKeyDown={(event) =>
            move(
              event,
              selectedRows.map((item) => item.id),
              selectedPathId,
              setSelectedPathId,
            )
          }
        >
          <div className="network-field-column-title">
            <Crosshair /> Destinations
          </div>
          {selectedRows.map((path) => (
            <button
              aria-pressed={path.id === selected?.id}
              className={cn(path.id === selected?.id && "is-selected")}
              key={path.id}
              onClick={() => setSelectedPathId(path.id)}
              type="button"
            >
              <span>
                <strong>
                  {path.destination}
                  {path.remotePort ? `:${path.remotePort}` : ""}
                </strong>
                <small>
                  {path.protocol ?? "Protocol unknown"} · {path.addressScope ?? "scope unknown"}
                </small>
              </span>
              <StatusLabel tone={path.state === "listener" ? "info" : path.approved === false ? "warning" : "neutral"}>
                {path.state}
              </StatusLabel>
            </button>
          ))}
        </div>
        <aside className="network-field-context">
          <div className="network-field-column-title">
            <RadioTower /> Observation truth
          </div>
          {selected ? (
            <dl>
              <div>
                <dt>Process</dt>
                <dd>
                  {selected.processName}
                  {selected.pid ? ` · PID ${selected.pid}` : " · PID not collected"}
                </dd>
              </div>
              <div>
                <dt>Endpoint</dt>
                <dd>{selected.hostname ?? selected.deviceId ?? "Not attributed"}</dd>
              </div>
              <div>
                <dt>Socket</dt>
                <dd>
                  {selected.protocol ?? "Protocol unknown"} · {selected.direction ?? "Direction unknown"}
                </dd>
              </div>
              <div>
                <dt>Address class</dt>
                <dd>{selected.addressScope ?? "Unknown"}</dd>
              </div>
              <div>
                <dt>Approval</dt>
                <dd>
                  {selected.approved === true ? "Approved" : selected.approved === false ? "Not approved" : "Unknown"}
                </dd>
              </div>
              <div>
                <dt>Observed</dt>
                <dd>{new Date(selected.observedAt).toLocaleString()}</dd>
              </div>
              <div>
                <dt>Related detection</dt>
                <dd>
                  {["high", "critical"].includes(selected.severity)
                    ? `${selected.severity} overlapping signal`
                    : "Not observed"}
                </dd>
              </div>
            </dl>
          ) : (
            <p>No relationship is selected.</p>
          )}
        </aside>
      </div>
    </section>
  );
}
