import type { EntityScope } from "@/types/tenancy";
import type { NetworkConnection, NetworkDecision, NetworkIntelligenceItem, NetworkSummary } from "@/types/network/core";
import type { NetworkGraph } from "@/types/network/graph";
import type { NetworkInvestigation } from "@/types/network/investigation";
import type { NetworkActivity, NetworkDomain, NetworkSensor } from "@/types/network/providers";

export type NetworkOverviewData = EntityScope & {
  summary: NetworkSummary;
  decisions: NetworkDecision[];
  intelligence: NetworkIntelligenceItem[];
  graph: NetworkGraph;
  suspiciousConnections: NetworkConnection[];
  sensors: NetworkSensor[];
  domains: NetworkDomain[];
  recentActivity: NetworkActivity[];
};

export type NetworkWorkspacePayload = EntityScope & {
  overview: NetworkOverviewData;
  connections: NetworkConnection[];
  domains: NetworkDomain[];
  sensors: NetworkSensor[];
  investigations: NetworkInvestigation[];
};
