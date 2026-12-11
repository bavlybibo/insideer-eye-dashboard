"use client";
import { Filter, ListFilter, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { agentFleetCapabilityIds as capabilityIds } from "./agent-fleet-capabilities";
import type { FleetSort } from "./agent-fleet-sorting";
import type { AgentFleetStatus, ManagedAgent } from "@/types/agent-management";
export function AgentFleetFilters({
  query,
  setQuery,
  platform,
  setPlatform,
  capability,
  setCapability,
  status,
  setStatus,
  sort,
  setSort,
}: {
  query: string;
  setQuery: (v: string) => void;
  platform: ManagedAgent["os"] | "all";
  setPlatform: (v: ManagedAgent["os"] | "all") => void;
  capability: string;
  setCapability: (v: string) => void;
  status: AgentFleetStatus | "all";
  setStatus: (v: AgentFleetStatus | "all") => void;
  sort: FleetSort;
  setSort: (v: FleetSort) => void;
}) {
  return (
    <div className="agent-fleet-filters mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(14rem,1fr)_repeat(4,minmax(9rem,.5fr))]">
      <label className="agent-search-field relative block">
        <Search aria-hidden="true" />
        <Input
          aria-label="Search endpoints"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search hostname, Agent ID, owner…"
        />
      </label>
      <label className="agent-select-field relative block">
        <Filter aria-hidden="true" />
        <Select
          aria-label="Filter Agent operating system"
          value={platform}
          onChange={(event) => setPlatform(event.target.value as typeof platform)}
        >
          <option value="all">All platforms</option>
          <option value="windows">Windows</option>
          <option value="linux">Linux</option>
          <option value="macos">macOS</option>
        </Select>
      </label>
      <label className="agent-select-field relative block">
        <Filter aria-hidden="true" />
        <Select
          aria-label="Filter advertised capability"
          value={capability}
          onChange={(event) => setCapability(event.target.value)}
        >
          <option value="all">Any advertised capability</option>
          {capabilityIds.map((id) => (
            <option key={id} value={id}>
              {id.replaceAll("_", " ")}
            </option>
          ))}
        </Select>
      </label>
      <label className="agent-select-field relative block">
        <Filter aria-hidden="true" />
        <Select
          value={status}
          onChange={(event) => setStatus(event.target.value as typeof status)}
          aria-label="Filter Agent status"
        >
          <option value="all">All statuses</option>
          <option value="healthy">Healthy</option>
          <option value="attention">Attention</option>
          <option value="offline">Offline</option>
          <option value="outdated">Outdated</option>
          <option value="enrolling">Enrolling</option>
          <option value="unenrolled">Unenrolled</option>
        </Select>
      </label>
      <label className="agent-select-field relative block">
        <ListFilter aria-hidden="true" />
        <Select
          value={sort}
          onChange={(event) => setSort(event.target.value as FleetSort)}
          aria-label="Sort Agent fleet"
        >
          <option value="attention">Highest attention</option>
          <option value="heartbeat">Oldest heartbeat</option>
          <option value="health">Lowest health</option>
          <option value="queue">Most queued events</option>
          <option value="version">Oldest version</option>
          <option value="recent">Recently connected</option>
        </Select>
      </label>
    </div>
  );
}
