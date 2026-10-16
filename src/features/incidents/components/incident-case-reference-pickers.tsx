"use client";

import type { Incident } from "@/types/incident";

export function EvidencePicker({
  incident,
  selected,
  setSelected,
}: {
  incident: Incident;
  selected: string[];
  setSelected: (value: string[]) => void;
}) {
  return (
    <fieldset className="rounded-xl border border-border/70 p-3">
      <legend className="px-1 text-sm font-semibold">Evidence references</legend>
      <p className="mb-2 text-xs text-muted-foreground">
        Important lifecycle decisions require evidence already attached to this incident case.
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        {incident.evidence.map((item) => (
          <label className="flex gap-2 rounded-lg border border-border/60 p-2 text-sm" key={item.id}>
            <input
              checked={selected.includes(item.id)}
              onChange={(event) => setSelected(
                event.target.checked
                  ? [...new Set([...selected, item.id])]
                  : selected.filter((id) => id !== item.id),
              )}
              type="checkbox"
            />
            <span><strong>{item.title}</strong><small className="block text-muted-foreground">{item.id}</small></span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function ResponseActionPicker({
  incident,
  selected,
  setSelected,
}: {
  incident: Incident;
  selected: string[];
  setSelected: (value: string[]) => void;
}) {
  const actions = incident.responseActions ?? [];
  if (!actions.length) {
    return (
      <div className="rounded-xl border border-border/70 p-3 text-sm text-muted-foreground">
        No response-action receipts are attached to this incident. The decision can still reference evidence only.
      </div>
    );
  }
  return (
    <fieldset className="rounded-xl border border-border/70 p-3">
      <legend className="px-1 text-sm font-semibold">Response action receipts</legend>
      <p className="mb-2 text-xs text-muted-foreground">
        Link governed response records; selecting a receipt never executes or retries the action.
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        {actions.map((item) => (
          <label className="flex gap-2 rounded-lg border border-border/60 p-2 text-sm" key={item.id}>
            <input
              checked={selected.includes(item.id)}
              onChange={(event) => setSelected(
                event.target.checked
                  ? [...new Set([...selected, item.id])]
                  : selected.filter((id) => id !== item.id),
              )}
              type="checkbox"
            />
            <span>
              <strong>{item.type.replaceAll("_", " ")}</strong>
              <small className="block text-muted-foreground">{item.state} · {item.target.type}:{item.target.id}</small>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
