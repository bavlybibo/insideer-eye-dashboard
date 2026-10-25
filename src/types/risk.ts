export type RiskLevel = "critical" | "high" | "medium" | "low";
export type RiskTrendDirection = "up" | "down" | "stable";
export type RiskCategory = "identity" | "device" | "data" | "network" | "policy";
export type TopologyNodeKind =
  | "internet"
  | "firewall"
  | "cloud"
  | "location"
  | "department"
  | "server"
  | "device";

export type RiskSummary = {
  score: number;
  previousScore: number;
  targetScore: number;
  monthlyReduction: number;
  exposedAssets: number;
  criticalPaths: number;
  pendingDecisions: number;
  lastCalculatedAt: string;
  modelVersion: string;
  confidence: number;
  dataCompleteness: number;
  sourceCoverage: number;
  primaryReason: string;
};

export type RiskDimension = {
  id: RiskCategory;
  label: string;
  score: number;
  previousScore: number;
  trend: RiskTrendDirection;
  affectedEntities: number;
  openFindings: number;
  description: string;
  color: string;
  sparkline: number[];
  confidence?: number;
  evidenceCoverage?: number;
  businessImpact?: "low" | "medium" | "high" | "critical";
  verificationState?: "observed" | "inferred" | "confirmed" | "verified";
};

export type RiskDriver = {
  id: string;
  title: string;
  category: RiskCategory;
  contribution: number;
  affectedEntities: number;
  level: RiskLevel;
  change: number;
  summary: string;
  recommendedAction: string;
};

export type TopologyNode = {
  id: string;
  label: string;
  subtitle: string;
  kind: TopologyNodeKind;
  x: number;
  y: number;
  riskScore: number;
  status: "healthy" | "attention" | "critical" | "offline";
  entityCount?: number;
  location?: string;
  owner?: string;
  findings: string[];
  metrics: Array<{ label: string; value: string }>;
};

export type TopologyConnection = {
  id: string;
  source: string;
  target: string;
  status: "normal" | "attention" | "critical";
  label?: string;
  traffic?: string;
};

export type AttackPathStep = {
  id: string;
  order: number;
  nodeId: string;
  label: string;
  technique: string;
  detail: string;
  confidence: number;
  verificationState?: "observed" | "inferred" | "confirmed" | "verified";
  observedAt?: string;
};

export type AttackPath = {
  id: string;
  title: string;
  level: RiskLevel;
  likelihood: number;
  businessImpact: string;
  source: string;
  target: string;
  summary: string;
  steps: AttackPathStep[];
  remediation: string[];
};

export type DepartmentRisk = {
  id: string;
  department: string;
  devices: number;
  users: number;
  score: number;
  level: RiskLevel;
  identity: number;
  device: number;
  data: number;
  network: number;
  policy: number;
  trend: number;
};

export type RiskTrendPoint = {
  label: string;
  total: number;
  identity: number;
  device: number;
  network: number;
};

export type RiskPrediction = {
  id: string;
  title: string;
  horizon: string;
  confidence: number;
  expectedChange: number;
  tone: "positive" | "negative" | "neutral";
  explanation: string;
};

export type RiskCenterData = {
  summary: RiskSummary;
  dimensions: RiskDimension[];
  drivers: RiskDriver[];
  topology: {
    nodes: TopologyNode[];
    connections: TopologyConnection[];
  };
  attackPaths: AttackPath[];
  departments: DepartmentRisk[];
  trends: RiskTrendPoint[];
  predictions: RiskPrediction[];
};

export type RiskEvidence = {
  id: string;
  source: string;
  summary: string;
  collectedAt: string;
  entityIds: string[];
};

export type AcceptedRisk = {
  id: string;
  factorId: string;
  justification: string;
  acceptedBy: string;
  acceptedAt: string;
  expiresAt: string;
  approvalId?: string;
};

export type RiskFactor = {
  id: string;
  category: RiskCategory;
  source: string;
  evidence: RiskEvidence[];
  weight: number;
  affectedAssets: string[];
  businessImpact: string;
  confidence: number;
  firstSeen: string;
  lastSeen: string;
  recommendedAction: string;
};

/** Canonical API risk model. Presentation summaries remain separate. */
export type EnterpriseRiskScore = {
  id: string;
  tenantId: string;
  organizationId: string;
  environmentId: string;
  overall: number;
  identity: number;
  device: number;
  network: number;
  data: number;
  policy: number;
  trend: RiskTrendDirection;
  modelVersion: string;
  calculatedAt: string;
  confidence: number;
  dataCompleteness: number;
  sourceCoverage: number;
  previousScore?: number;
  factors: RiskFactor[];
  acceptedRisks: AcceptedRisk[];
};
