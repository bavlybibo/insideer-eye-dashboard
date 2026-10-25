import type { HuntingQueryInput } from "@/types/agent-control-plane";
import type { TelemetrySeverity } from "@/types/insider-risk";
import type { EntityScope } from "@/types/tenancy";
import type { DetectionEfficacyRun } from "@/types/detection-efficacy";

export const detectionRuleStates = [
  "draft",
  "validated",
  "testing",
  "enabled",
  "disabled",
  "deprecated",
] as const;

export type DetectionRuleState = (typeof detectionRuleStates)[number];

export const detectionRuleHealthStates = [
  "healthy",
  "no_data",
  "query_failing",
  "excessive_volume",
  "never_triggered",
] as const;

export type DetectionRuleHealth = (typeof detectionRuleHealthStates)[number];
export type DetectionRuleSeverity = Exclude<TelemetrySeverity, "informational">;

export type DetectionRuleException = {
  id: string;
  field: string;
  operator: "eq" | "neq" | "contains" | "in";
  value: string | number | boolean | Array<string | number | boolean>;
  reason: string;
  expiresAt?: string;
};

export type DetectionRuleConfig = {
  query: HuntingQueryInput;
  severity: DetectionRuleSeverity;
  mitreTechniques: string[];
  mitreTactics: string[];
  entityFields: string[];
  scheduleMinutes: number;
  lookbackHours: number;
  thresholdCount: number;
  suppressionMinutes: number;
  deduplicationFields: string[];
  exceptions: DetectionRuleException[];
  evidenceFields: string[];
  maxAlertsPerRun: number;
};

export type DetectionRule = EntityScope & DetectionRuleConfig & {
  id: string;
  name: string;
  description: string;
  ownerId: string;
  sourceHuntId?: string;
  state: DetectionRuleState;
  health: DetectionRuleHealth;
  currentVersion: number;
  nextRunAt?: string;
  lastValidatedAt?: string;
  lastValidatedVersion?: number;
  lastBacktestAt?: string;
  lastBacktestVersion?: number;
  lastRunAt?: string;
  lastMatchAt?: string;
  lastRunDurationMs?: number;
  lastRunRowCount?: number;
  lastRunMatchCount?: number;
  consecutiveNoMatchRuns: number;
  lastError?: string;
  lifecycleHistory: Array<{ state: DetectionRuleState; actorId: string; at: string; reason: string }>;
  createdAt: string;
  updatedAt: string;
};

export type DetectionRuleVersion = EntityScope & {
  ruleId: string;
  version: number;
  state: DetectionRuleState;
  createdBy: string;
  changeSummary: string;
  snapshot: DetectionRule;
  createdAt: string;
};

export type DetectionRuleCreateInput = {
  name: string;
  description?: string;
  sourceHuntId?: string;
  config: DetectionRuleConfig;
};

export type DetectionRuleUpdateInput = {
  expectedVersion: number;
  name?: string;
  description?: string;
  ownerId?: string;
  changeSummary: string;
  config?: Partial<DetectionRuleConfig>;
};

export type DetectionRuleAction = "validate" | "test" | "backtest" | "enable" | "disable" | "deprecate";

export type DetectionRuleBacktest = EntityScope & {
  id: string;
  ruleId: string;
  ruleVersion: number;
  actorId: string;
  windowHours: number;
  rawRowCount: number;
  eligibleRowCount: number;
  excludedRowCount: number;
  matchCount: number;
  distinctDevices: number;
  distinctUsers: number;
  durationMs: number;
  volumeState: "normal" | "excessive";
  examples: Array<{
    key: string;
    count: number;
    deviceId?: string;
    userId?: string;
    evidenceEventIds: string[];
  }>;
  createdAt: string;
};

export type DetectionRuleRun = EntityScope & {
  id: string;
  ruleId: string;
  ruleVersion: number;
  state: "running" | "completed" | "failed";
  rawRowCount: number;
  eligibleRowCount: number;
  matchCount: number;
  emittedCount: number;
  suppressedCount: number;
  durationMs: number;
  error?: string;
  startedAt: string;
  finishedAt?: string;
};

export type DetectionEngineeringOverview = {
  generatedAt: string;
  savedHunts: Array<{
    id: string;
    name: string;
    description: string;
    ownerId: string;
    visibility: "private" | "team";
    query: HuntingQueryInput;
    updatedAt: string;
  }>;
  rules: DetectionRule[];
  recentBacktests: DetectionRuleBacktest[];
  recentRuns: DetectionRuleRun[];
  efficacyRuns: DetectionEfficacyRun[];
  summary: {
    savedHunts: number;
    rules: number;
    enabled: number;
    unhealthy: number;
  };
};
