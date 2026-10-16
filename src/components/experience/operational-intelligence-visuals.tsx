"use client";

import {
  Fingerprint,
  HardDrive,
  Network,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  UserRound,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState, type CSSProperties } from "react";

import { ObservationMark } from "@/components/experience/insideer-eye-system";
import { StatusLabel } from "@/components/ui/badge";
import { DataState } from "@/components/ui/data-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { DeviceInventoryItem } from "@/types/device";
import type { DirectoryUser, UserBehaviorMetricAssessment } from "@/types/user-management";

const identityLayers = ["risk", "privilege", "device", "behavior"] as const;
type IdentityLayer = (typeof identityLayers)[number];
export type VisualScope = { ids: string[]; label: string } | null;

export function IdentityIntelligenceMap({
  users,
  selectedId,
  onSelect,
  onScopeChange,
}: {
  users: DirectoryUser[];
  selectedId?: string | null;
  onSelect: (id: string) => void;
  onScopeChange?: (scope: VisualScope) => void;
}) {
  const [layer, setLayer] = useState<IdentityLayer>("risk");
  const [query, setQuery] = useState("");
  const [riskyOnly, setRiskyOnly] = useState(false);
  const [privilegedOnly, setPrivilegedOnly] = useState(false);
  const [trustExceptionsOnly, setTrustExceptionsOnly] = useState(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);

  const scoped = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return users.filter((user) => {
      if (needle && !`${user.name} ${user.email} ${user.department} ${user.title}`.toLowerCase().includes(needle)) return false;
      if (riskyOnly && user.riskScore < 65) return false;
      if (privilegedOnly && !user.privileged) return false;
      if (trustExceptionsOnly && user.verified && user.devices.every((device) => device.status === "healthy")) return false;
      return true;
    });
  }, [privilegedOnly, query, riskyOnly, trustExceptionsOnly, users]);
  const scopeActive = Boolean(query.trim() || riskyOnly || privilegedOnly || trustExceptionsOnly);
  useEffect(() => {
    onScopeChange?.(scopeActive ? { ids: scoped.map((user) => user.id), label: "Identity map scope" } : null);
  }, [onScopeChange, scopeActive, scoped]);

  const ranked = useMemo(() => [...scoped].sort((a, b) => b.riskScore - a.riskScore).slice(0, 14), [scoped]);
  const selected = users.find((user) => user.id === selectedId) ?? ranked[0];
  const compared = compareIds.map((id) => users.find((user) => user.id === id)).filter(Boolean) as DirectoryUser[];
  const stats = useMemo(() => ({
    risky: users.filter((user) => user.riskScore >= 65).length,
    privileged: users.filter((user) => user.privileged).length,
    untrustedDevices: users.reduce((sum, user) => sum + user.devices.filter((device) => device.status !== "healthy").length, 0),
    anomalies: users.filter((user) => user.behaviorAssessment?.metrics.some((metric) => metric.current > metric.expectedRange.max)).length,
  }), [users]);

  function toggleCompare(id: string) {
    setCompareIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current.slice(-1), id]);
  }
  function clearScope() {
    setQuery("");
    setRiskyOnly(false);
    setPrivilegedOnly(false);
    setTrustExceptionsOnly(false);
  }

  return (
    <section className="identity-intelligence-layer identity-command-surface" aria-labelledby="identity-map-title">
      <header>
        <div><p>Identity behavior intelligence</p><h2 id="identity-map-title">Identity pressure map</h2><span>Graph controls update the directory scope and selected identity context.</span></div>
        <div className="identity-layer-switch" role="tablist" aria-label="Identity map layer">
          {identityLayers.map((item) => <button aria-selected={layer === item} className={cn(layer === item && "is-active")} key={item} onClick={() => setLayer(item)} role="tab" type="button">{item}</button>)}
        </div>
      </header>
      <div className="spatial-visual-toolbar" aria-label="Identity map controls">
        <label className="spatial-search"><Search aria-hidden="true" /><Input aria-label="Search identity map" onChange={(event) => setQuery(event.target.value)} placeholder="Search identities…" value={query} />{query ? <button aria-label="Clear identity map search" onClick={() => setQuery("")} type="button"><X /></button> : null}</label>
        <button aria-pressed={riskyOnly} className={cn(riskyOnly && "is-active")} onClick={() => setRiskyOnly((value) => !value)} type="button"><ShieldAlert /> Risky only</button>
        <button aria-pressed={privilegedOnly} className={cn(privilegedOnly && "is-active")} onClick={() => setPrivilegedOnly((value) => !value)} type="button"><Fingerprint /> Privileged</button>
        <button aria-pressed={trustExceptionsOnly} className={cn(trustExceptionsOnly && "is-active")} onClick={() => setTrustExceptionsOnly((value) => !value)} type="button"><SlidersHorizontal /> Trust exceptions</button>
        {scopeActive ? <button onClick={clearScope} type="button"><X /> Clear visual scope</button> : null}
      </div>
      <div className="identity-intelligence-grid">
        <div className="identity-map-canvas">
          <svg aria-labelledby="identity-map-svg-title identity-map-svg-desc" role="img" viewBox="0 0 760 350">
            <title id="identity-map-svg-title">Identity pressure map</title>
            <desc id="identity-map-svg-desc">Provider-backed identities positioned by the selected behavior layer. Select a node to update the details rail.</desc>
            <defs><linearGradient id="identity-path" x1="0" y1="0" x2="1" y2="1"><stop stopColor="var(--brand-cyan)" stopOpacity=".36"/><stop offset="1" stopColor="var(--brand-blue)" stopOpacity=".05"/></linearGradient></defs>
            <path d="M48 278C172 90 320 314 452 122S668 136 726 54" fill="none" stroke="url(#identity-path)" strokeWidth="2" strokeDasharray="7 7" />
            {ranked.map((user, index) => {
              const columns = 7;
              const x = 58 + (index % columns) * 105 + ((index % 2) * 12);
              const y = 78 + Math.floor(index / columns) * 178 + (user.privileged ? -14 : 18);
              const value = identityValue(user, layer);
              const tone = user.riskLevel === "critical" ? "danger" : user.riskLevel === "high" ? "warning" : user.riskLevel === "medium" ? "info" : "success";
              const radius = 17 + Math.min(20, Math.round(value / 6));
              const comparing = compareIds.includes(user.id);
              return (
                <g className={cn("identity-map-node", selected?.id === user.id && "is-selected", comparing && "is-comparing")} key={user.id} onClick={() => onSelect(user.id)} role="button" tabIndex={0} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onSelect(user.id); } }} aria-label={`${user.name}, ${layer} ${value}`}>
                  <circle cx={x} cy={y} r={radius + 9} fill={`color-mix(in srgb, var(--${tone}) 5%, transparent)`} stroke={`color-mix(in srgb, var(--${tone}) 20%, transparent)`} strokeDasharray={user.privileged ? "3 3" : undefined} />
                  <circle cx={x} cy={y} r={radius} fill="var(--card)" stroke={`var(--${tone})`} strokeWidth={selected?.id === user.id ? 3 : comparing ? 2.5 : 1.5} />
                  <text x={x} y={y + 4} textAnchor="middle">{user.initials}</text>
                  <text className="identity-map-node-label" x={x} y={y + radius + 19} textAnchor="middle">{user.name}</text>
                </g>
              );
            })}
          </svg>
          {!ranked.length ? <div className="spatial-empty"><UserRound /><strong>No identities in this visual scope</strong><button onClick={clearScope} type="button">Reset graph filters</button></div> : null}
          <div className="identity-map-legend"><span><i className="is-danger"/>Critical/high risk</span><span><i className="is-info"/>Review range</span><span><i className="is-dashed"/>Privileged identity</span><span>{ranked.length} visible of {users.length}</span></div>
        </div>
        <IdentityMapInspector
          compareIds={compareIds}
          compared={compared}
          onCompare={toggleCompare}
          onOpen={onSelect}
          selected={selected}
        />
      </div>
      <footer><span><Fingerprint/> {stats.risky} high-risk</span><span><ShieldAlert/> {stats.privileged} privileged</span><span><HardDrive/> {stats.untrustedDevices} device trust exceptions</span><span><Network/> {stats.anomalies} peer anomalies</span></footer>
    </section>
  );
}

function IdentityMapInspector({
  compareIds,
  compared,
  onCompare,
  onOpen,
  selected,
}: {
  compareIds: string[];
  compared: DirectoryUser[];
  onCompare: (id: string) => void;
  onOpen: (id: string) => void;
  selected?: DirectoryUser;
}) {
  if (!selected) {
    return (
      <aside aria-live="polite" className="identity-map-inspector"><DataState compact state="not-collected" title="Identity not collected" description="No identity is available in the current scope." /></aside>
    );
  }

  const comparedSelected = compareIds.includes(selected.id);
  const riskTone =
    selected.riskScore >= 80
      ? "danger"
      : selected.riskScore >= 50
        ? "warning"
        : "success";

  return (
    <aside aria-live="polite" className="identity-map-inspector">
      <header>
        <ObservationMark
          tone={selected.riskScore >= 65 ? "warning" : "success"}
        />
        <div>
          <p>Selected identity</p>
          <h3>{selected.name}</h3>
          <span>
            {selected.title} · {selected.department}
          </span>
        </div>
        <StatusLabel tone={riskTone}>{selected.riskScore} risk</StatusLabel>
      </header>
      <dl>
        <div>
          <dt>Privilege</dt>
          <dd>{selected.privileged ? "Privileged" : "Standard"}</dd>
        </div>
        <div>
          <dt>Devices</dt>
          <dd>{selected.assignedDevices}</dd>
        </div>
        <div>
          <dt>Authentication</dt>
          <dd>{selected.verified ? "Verified" : "Review"}</dd>
        </div>
        <div>
          <dt>Last behavior</dt>
          <dd>{selected.lastActivity}</dd>
        </div>
      </dl>
      <BehaviorDeviation
        metrics={selected.behaviorAssessment?.metrics ?? []}
      />
      <div className="spatial-inspector-actions">
        <Button onClick={() => onOpen(selected.id)} size="sm" variant="outline">
          Open identity context
        </Button>
        <Button
          aria-pressed={comparedSelected}
          onClick={() => onCompare(selected.id)}
          size="sm"
          variant="ghost"
        >
          {comparedSelected ? "Remove comparison" : "Compare identity"}
        </Button>
      </div>

      {compared.length === 2 ? (
        <div className="identity-comparison">
          <h4>Identity comparison</h4>
          {compared.map((user) => (
            <div key={user.id}>
              <strong>{user.name}</strong>
              <span>{user.riskScore} risk</span>
              <small>
                {user.privileged ? "Privileged" : "Standard"} ·{" "}
                {user.assignedDevices} devices
              </small>
            </div>
          ))}
        </div>
      ) : null}
    </aside>
  );
}

function BehaviorDeviation({ metrics }: { metrics: UserBehaviorMetricAssessment[] }) {
  if (!metrics.length) return <DataState className="identity-no-behavior" compact state="provider-unavailable" title="Behavior assessment unavailable" description="The current provider did not return behavior assessment evidence." />;
  return <div className="identity-behavior-wave" aria-label="Behavior deviation"><h4>Behavior deviation</h4>{metrics.slice(0, 4).map((metric) => { const max = Math.max(metric.current, metric.peer, metric.expectedRange.max, 1); return <div key={metric.id}><span>{metric.label}</span><i><b style={{ width: `${Math.min(100, (metric.current / max) * 100)}%` }}/><em style={{ left: `${Math.min(100, (metric.peer / max) * 100)}%` }}/></i><small>{metric.current}{metric.unit} · peer {metric.peer}{metric.unit}</small></div>; })}</div>;
}

function identityValue(user: DirectoryUser, layer: IdentityLayer) {
  if (layer === "risk") return user.riskScore;
  if (layer === "privilege") return user.privileged ? Math.min(100, 55 + user.permissions.adminRoles * 10 + user.permissions.securityRoles * 5) : 20;
  if (layer === "device") return user.devices.length ? Math.round((user.devices.filter((device) => device.status === "healthy").length / user.devices.length) * 100) : 0;
  const metric = user.behaviorAssessment?.metrics[0];
  if (!metric) return 0;
  const max = Math.max(metric.expectedRange.max, 1);
  return Math.min(100, Math.round((metric.current / max) * 70));
}

export function FleetTopology({ devices, onSelect, onScopeChange }: { devices: DeviceInventoryItem[]; onSelect: (id: string) => void; onScopeChange?: (scope: VisualScope) => void }) {
  const [dimension, setDimension] = useState<"department" | "os" | "status">("department");
  const [query, setQuery] = useState("");
  const [attentionOnly, setAttentionOnly] = useState(false);
  const [selectedCluster, setSelectedCluster] = useState<string | null>(null);
  const filteredDevices = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return devices.filter((device) => {
      if (needle && !`${device.hostname} ${device.displayName} ${device.user} ${device.department} ${device.os}`.toLowerCase().includes(needle)) return false;
      if (attentionOnly && device.riskScore < 65 && device.status === "online" && device.patchStatus === "current") return false;
      return true;
    });
  }, [attentionOnly, devices, query]);
  const groups = useMemo(() => {
    const map = new Map<string, DeviceInventoryItem[]>();
    filteredDevices.forEach((device) => {
      const key = dimension === "department" ? device.department : dimension === "os" ? device.os : device.status;
      map.set(key, [...(map.get(key) ?? []), device]);
    });
    return [...map.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 8);
  }, [filteredDevices, dimension]);
  const max = Math.max(1, ...groups.map(([, items]) => items.length));
  const scopeActive = Boolean(query.trim() || attentionOnly || selectedCluster);
  useEffect(() => {
    const selectedItems = selectedCluster ? groups.find(([label]) => label === selectedCluster)?.[1] ?? [] : filteredDevices;
    onScopeChange?.(scopeActive ? { ids: selectedItems.map((device) => device.id), label: selectedCluster ?? "Fleet topology scope" } : null);
  }, [filteredDevices, groups, onScopeChange, scopeActive, selectedCluster]);

  function selectCluster(label: string, items: DeviceInventoryItem[]) {
    setSelectedCluster((current) => current === label ? null : label);
    const highestRisk = [...items].sort((a, b) => b.riskScore - a.riskScore)[0];
    if (highestRisk) onSelect(highestRisk.id);
  }
  function clearScope() { setQuery(""); setAttentionOnly(false); setSelectedCluster(null); }

  return (
    <section className="fleet-topology fleet-command-surface" aria-labelledby="fleet-topology-title">
      <header><div><p>Fleet topology</p><h2 id="fleet-topology-title">Operational clusters and exposure pressure</h2><span>Cluster selection filters the inventory while endpoint selection updates the details rail.</span></div><label>Group by<select value={dimension} onChange={(event) => { setDimension(event.target.value as typeof dimension); setSelectedCluster(null); }}><option value="department">Department</option><option value="os">Operating system</option><option value="status">Operating state</option></select></label></header>
      <div className="spatial-visual-toolbar" aria-label="Fleet topology controls"><label className="spatial-search"><Search/><Input aria-label="Search fleet topology" onChange={(event) => setQuery(event.target.value)} placeholder="Search endpoint or cluster…" value={query}/>{query ? <button aria-label="Clear fleet topology search" onClick={() => setQuery("")} type="button"><X/></button> : null}</label><button aria-pressed={attentionOnly} className={cn(attentionOnly && "is-active")} onClick={() => setAttentionOnly((value) => !value)} type="button"><ShieldAlert/> Needs attention</button>{selectedCluster ? <button className="is-active" onClick={() => setSelectedCluster(null)} type="button"><Network/> {selectedCluster}</button> : null}{scopeActive ? <button onClick={clearScope} type="button"><X/> Clear visual scope</button> : null}</div>
      <div className="fleet-topology-layout">
        <div className="fleet-cluster-field" role="list" aria-label={`Device clusters grouped by ${dimension}`}>
          {groups.map(([label, items], index) => {
            const avgRisk = Math.round(items.reduce((sum, item) => sum + item.riskScore, 0) / Math.max(1, items.length));
            const tone = avgRisk >= 80 ? "danger" : avgRisk >= 55 ? "warning" : avgRisk >= 30 ? "info" : "success";
            return <div className={cn("fleet-cluster", `is-${tone}`, selectedCluster === label && "is-selected")} key={label} role="listitem" style={{ "--cluster-size": `${5.5 + (items.length / max) * 5}rem`, "--cluster-x": `${11 + (index % 4) * 25}%`, "--cluster-y": `${24 + Math.floor(index / 4) * 54}%` } as CSSProperties}><button aria-label={`${label}, ${items.length} devices, average risk ${avgRisk}`} aria-pressed={selectedCluster === label} onClick={() => selectCluster(label, items)} type="button"><span><strong>{items.length}</strong><small>{label}</small></span><i>{avgRisk}</i></button></div>;
          })}
          {!groups.length ? <div className="spatial-empty"><HardDrive/><strong>No endpoints in this topology scope</strong><button onClick={clearScope} type="button">Reset topology filters</button></div> : null}
          <svg aria-hidden="true" viewBox="0 0 800 340" preserveAspectRatio="none"><path d="M70 198C184 42 287 282 407 138S612 259 748 88"/><path d="M90 270C217 157 302 328 463 210S650 192 734 250"/></svg>
        </div>
        <div className="fleet-pressure-list"><h3>Needs attention</h3>{[...filteredDevices].sort((a,b)=>b.riskScore-a.riskScore).slice(0,6).map((device)=><button key={device.id} onClick={()=>onSelect(device.id)} type="button"><span className={cn("fleet-device-state", `is-${device.status}`)}><HardDrive/></span><div><strong>{device.hostname}</strong><p>{device.department} · {device.os}</p></div><span><b>{device.riskScore}</b><small>{device.patchStatus} patch</small></span></button>)}</div>
      </div>
      <footer><span><ShieldCheck/> {devices.filter((device)=>device.agentStatus==="connected").length} connected agents</span><span><ShieldAlert/> {devices.filter((device)=>device.patchStatus==="critical").length} critical patch gaps</span><span><Network/> {new Set(devices.map((device)=>device.department)).size} departments</span><span>{filteredDevices.length} visible of {devices.length}</span></footer>
    </section>
  );
}
