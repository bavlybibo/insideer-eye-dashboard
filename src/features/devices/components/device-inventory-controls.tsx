import type { CSSProperties } from "react";

import type { DeviceInventoryItem, DeviceStatus, OperatingSystem } from "@/types/device";

const platforms: OperatingSystem[] = ["Windows", "Linux", "macOS"];
const states: DeviceStatus[] = ["online", "degraded", "offline", "isolated"];

export function FleetMatrix({
  devices,
  onSelectCell,
}: {
  devices: DeviceInventoryItem[];
  onSelectCell: (platform: OperatingSystem, state: DeviceStatus) => void;
}) {
  const counts = new Map<string, DeviceInventoryItem[]>();
  for (const platform of platforms) {
    for (const state of states) {
      counts.set(
        `${platform}:${state}`,
        devices.filter((device) => device.os === platform && device.status === state),
      );
    }
  }

  const max = Math.max(1, ...Array.from(counts.values(), (items) => items.length));

  return (
    <section aria-labelledby="fleet-matrix-title" className="ie-fleet-matrix">
      <header>
        <div>
          <p>Fleet matrix</p>
          <h2 id="fleet-matrix-title">Platform by operating state</h2>
        </div>
        <span>{devices.length} devices</span>
      </header>
      <div className="ie-fleet-matrix-grid">
        <span aria-hidden="true" />
        {states.map((state) => (
          <strong key={state}>{state}</strong>
        ))}
        {platforms.map((platform) => (
          <div className="contents" key={platform}>
            <strong>{platform}</strong>
            {states.map((state) => {
              const items = counts.get(`${platform}:${state}`) ?? [];
              const count = items.length;
              const averageRisk = count
                ? Math.round(items.reduce((sum, device) => sum + device.riskScore, 0) / count)
                : 0;

              return (
                <button
                  aria-label={`${platform} ${state}: ${count} devices, average risk ${averageRisk}`}
                  className={`is-${state}`}
                  disabled={!count}
                  key={state}
                  onClick={() => onSelectCell(platform, state)}
                  style={{ "--matrix-alpha": `${Math.round(6 + (count / max) * 18)}%` } as CSSProperties}
                  type="button"
                >
                  <b>{count}</b>
                  <small>
                    {state} · risk {averageRisk}
                  </small>
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </section>
  );
}

export function DeviceFilterSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
}) {
  return (
    <label className="sr-only-label">
      <span>{label}</span>
      <select
        aria-label={label}
        className="identity-filter-select"
        onChange={(event) => onChange(event.target.value)}
        value={value}
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {option === "all" ? label : option.charAt(0).toUpperCase() + option.slice(1)}
          </option>
        ))}
      </select>
    </label>
  );
}
