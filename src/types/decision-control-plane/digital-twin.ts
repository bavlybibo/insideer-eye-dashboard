import type {
  EntityReference,
  ProviderReference,
  TelemetryState,
} from "@/types/decision-control-plane/core";

export type DigitalTwinNode = EntityReference & {
  layer:
    | "business"
    | "identity"
    | "device"
    | "application"
    | "data"
    | "network"
    | "control"
    | "risk"
    | "incident"
    | "decision";
  status: "healthy" | "attention" | "critical" | "unknown";
  telemetryState?: TelemetryState;
  relatedEntityId?: string;
  healthScore?: number;
  metadata?: Record<string, unknown>;
  x?: number;
  y?: number;
};

export type DigitalTwinEdge = {
  id: string;
  source: string;
  target: string;
  relationship: string;
  relation?: string;
  riskContribution: number;
  weight?: number;
  active: boolean;
  metadata?: Record<string, unknown>;
};

export type DigitalTwinGraph = {
  nodes: DigitalTwinNode[];
  edges: DigitalTwinEdge[];
  generatedAt: string;
  source: ProviderReference;
  simulated: boolean;
};

export type SavedView = {
  id: string;
  name: string;
  system: boolean;
  ownerId?: string;
  filters: Record<string, string | number | boolean | string[]>;
  columns: string[];
  sort: { key: string; direction: "asc" | "desc" };
  version?: number;
  updatedAt?: string;
};

export type FilterDefinition = {
  id: string;
  label: string;
  type: "select" | "multi-select" | "range" | "date" | "boolean";
  options?: Array<{ label: string; value: string }>;
};

export type SessionChangeQuery = {
  since: string;
  until: string;
  environmentId: string;
  userId: string;
};

export type SessionChange = {
  id: string;
  type: "decision" | "approval" | "patch" | "risk" | "application" | "policy" | "telemetry";
  title: string;
  detail: string;
  at: string;
  tone: "info" | "success" | "warning" | "danger";
  href: string;
  reviewed: boolean;
  businessArea: string;
  previousValue?: unknown;
  currentValue?: unknown;
  delta?: number;
  source?: ProviderReference;
  relatedEntity?: EntityReference;
  relatedDecisionId?: string;
};

