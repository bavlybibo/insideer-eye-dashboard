"use client";

import { ArrowRight, Crosshair, Network, RadioTower } from "lucide-react";
import { useMemo, useState, type KeyboardEvent } from "react";

import { StatusLabel } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { LiveNetworkPath } from "@/services/operational-views.service";

export function ProcessDestinationField({ paths }: { paths: LiveNetworkPath[] }) {
  const processes = useMemo(() => {
    const groups = new Map<string, LiveNetworkPath[]>();
    for (const path of paths) groups.set(path.processName, [...(groups.get(path.processName) ?? []), path]);
    return [...groups.entries()]
      .map(([name, rows]) => ({
        name,
        rows,
        elevated: rows.filter((row) => ["high", "critical"].includes(row.severity)).length,
      }))
      .sort((a, b) => b.elevated - a.elevated || b.rows.length - a.rows.length || a.name.localeCompare(b.name));
  }, [paths]);
  const [selectedProcess, setSelectedProcess] = useState(processes[0]?.name ?? "");
  const selectedRows = processes.find((item) => item.name === selectedProcess)?.rows ?? [];
  const [selectedPathId, setSelectedPathId] = useState(selectedRows[0]?.id ?? "");
  const selected = selectedRows.find((item) => item.id === selectedPathId) ?? selectedRows[0];

  function selectProcess(name: string) {
    const rows = processes.find((item) => item.name === name)?.rows ?? [];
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
  }

  return (
    <section className="network-relationship-field" aria-labelledby="network-field-title">
      <header>
        <div>
          <span>Relationship field</span>
          <h2 id="network-field-title">Process to destination</h2>
          <p>
            Every edge below is a retained socket observation. Selection changes context only; it does not infer
            causality.
          </p>
        </div>
        <StatusLabel tone="info">{paths.length} observed relationships</StatusLabel>
      </header>
      <div className="network-field-grid">
        <div
          className="network-field-list"
          onKeyDown={(event) =>
            move(
              event,
              processes.map((item) => item.name),
              selectedProcess,
              selectProcess,
            )
          }
        >
          <div className="network-field-column-title">
            <Network /> Processes
          </div>
          {processes.map((process) => (
            <button
              className={cn(process.name === selectedProcess && "is-selected")}
              key={process.name}
              onClick={() => selectProcess(process.name)}
              type="button"
            >
              <span>
                <strong>{process.name}</strong>
                <small>{process.rows.length} socket observation(s)</small>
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
              <div><dt>Source</dt><dd>Endpoint Agent · {selected.truthState ?? "Unknown truth"}</dd></div>
              <div><dt>Provider</dt><dd>{selected.providerId ?? "Not recorded"}</dd></div>
              <div><dt>Observation ID</dt><dd className="break-all">{selected.id}</dd></div>
              <div><dt>Received</dt><dd>{selected.receivedAt ? new Date(selected.receivedAt).toLocaleString() : "Not recorded"}</dd></div>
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
