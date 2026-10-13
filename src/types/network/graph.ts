import type { EntityScope } from "@/types/tenancy";

export type NetworkGraphNodeType =
  | "internet_gateway" | "firewall" | "router" | "location" | "segment" | "vlan"
  | "department" | "user" | "device" | "server" | "application" | "cloud_service"
  | "domain" | "sensor";

export type NetworkGraphNode = EntityScope & {
  id: string;
  label: string;
  type: NetworkGraphNodeType;
  status: "healthy" | "attention" | "critical" | "unknown";
  riskScore: number;
  clusterId?: string;
  expandable?: boolean;
  childCount?: number;
  metadata: {
    devices?: number;
    users?: number;
    segments?: number;
    cloudServices?: number;
    criticalAssets?: number;
    sensorCoverage?: number;
    agentHealth?: number;
    policyCoverage?: number;
    dnsVisibility?: number;
    patchReadiness?: number;
    concerns?: string[];
    topDestinations?: string[];
  };
};

export type NetworkGraphEdge = EntityScope & {
  id: string;
  source: string;
  target: string;
  relationship: "connects_to" | "routes_through" | "belongs_to" | "communicates_with" | "monitored_by" | "protected_by" | "hosts" | "depends_on";
  status: "healthy" | "attention" | "critical";
  suspicious?: boolean;
};

export type NetworkGraph = EntityScope & {
  nodes: NetworkGraphNode[];
  edges: NetworkGraphEdge[];
  clusters: Array<{ id: string; label: string; nodeCount: number }>;
  nextCursor?: string;
  progressiveLoading: boolean;
};
