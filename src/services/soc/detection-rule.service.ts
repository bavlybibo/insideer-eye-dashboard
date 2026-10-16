import "server-only";

import { hasPermission } from "@/config/rbac";
import { listDetectionRuleRecords, loadDetectionEvidenceOverview, loadDetectionRule, loadDetectionRuleDetailRecords, withDetectionRuleTransaction } from "@/repositories/soc/detection-rule.repository";
import { auditAgentControlPlaneEvent } from "@/services/agent-control-plane/audit";
import { createAgentControlPlaneId } from "@/services/agent-control-plane/shared";
import { listSavedHunts, runHuntingQuery } from "@/services/agent-hunting.service";
import { findIamUserById } from "@/services/iam/directory.service";
import { backtestHealth, evaluateDetectionRows, validateDetectionRuleConfig } from "@/services/soc/detection-rule-shared";
import { listDetectionEfficacyRuns } from "@/services/soc/detection-efficacy.service";
import type { DetectionEngineeringOverview, DetectionRule, DetectionRuleAction, DetectionRuleBacktest, DetectionRuleCreateInput, DetectionRuleUpdateInput } from "@/types/detection-engineering";
import type { EntityScope } from "@/types/tenancy";

export class DetectionRuleVersionConflictError extends Error {
  constructor(readonly expectedVersion: number, readonly actualVersion: number) {
    super(`Detection rule changed from v${expectedVersion} to v${actualVersion}. Refresh before saving.`);
    this.name = "DetectionRuleVersionConflictError";
  }
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.entries(value as Record<string, unknown>)
    .sort(([left], [right]) => left.localeCompare(right)).map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(",")}}`;
  return JSON.stringify(value) ?? "null";
}

function nextRunAt(scheduleMinutes: number, from = Date.now()) {
  return new Date(from + scheduleMinutes * 60_000).toISOString();
}

function lifecycle(rule: DetectionRule, state: DetectionRule["state"], actorId: string, reason: string, at: string) {
  return [...rule.lifecycleHistory.slice(-49), { state, actorId, reason, at }];
}

export async function listDetectionRules(scope: EntityScope) {
  return listDetectionRuleRecords(scope);
}

export async function createDetectionRule(scope: EntityScope, actorId: string, input: DetectionRuleCreateInput, correlationId: string) {
  validateDetectionRuleConfig(input.config);
  if (input.config.query.limit < input.config.thresholdCount) throw new Error("Query row limit cannot be smaller than the detection threshold.");
  if (input.sourceHuntId) {
    const hunts = await listSavedHunts(scope, actorId);
    const sourceHunt = hunts.find((hunt) => hunt.id === input.sourceHuntId);
    if (!sourceHunt) throw new Error("Source hunt is not visible in the current scope.");
    if (canonicalJson(sourceHunt.query) !== canonicalJson(input.config.query)) {
      throw new Error("Source-hunt provenance must match the promoted detection query. Re-save the current hunt or use Direct query provenance.");
    }
  }
  const now = new Date().toISOString();
  const rule: DetectionRule = {
    ...scope, ...input.config, id: createAgentControlPlaneId("detection_rule"), name: input.name,
    description: input.description ?? "", ownerId: actorId, sourceHuntId: input.sourceHuntId,
    state: "draft", health: "never_triggered", currentVersion: 1, consecutiveNoMatchRuns: 0,
    lifecycleHistory: [{ state: "draft", actorId, at: now, reason: "Rule created" }], createdAt: now, updatedAt: now,
  };
  await withDetectionRuleTransaction(scope, (repository) => repository.insert(rule, actorId, "Initial rule definition"));
  await auditAgentControlPlaneEvent({
    ...scope, type: "soc.detection_rule.created", actorId, actorType: "user", targetId: rule.id,
    correlationId, outcome: "success", details: { sourceHuntId: rule.sourceHuntId ?? null, table: rule.query.table, severity: rule.severity },
  });
  return rule;
}

const allowedLifecycleActions: Record<Exclude<DetectionRuleAction, "backtest">, DetectionRule["state"][]> = {
  validate: ["draft", "validated", "disabled"], test: ["validated", "disabled"], enable: ["testing", "disabled"],
  disable: ["validated", "testing", "enabled"], deprecate: ["draft", "validated", "testing", "enabled", "disabled"],
};

function assertLifecycleAction(rule: DetectionRule, action: DetectionRuleAction) {
  if (rule.state === "deprecated") throw new Error("Deprecated rules are immutable and cannot be executed.");
  if (action === "backtest") return;
  if (!allowedLifecycleActions[action].includes(rule.state)) {
    throw new Error(`Action ${action} is not allowed while the rule is ${rule.state}.`);
  }
}

export async function updateDetectionRule(scope: EntityScope, actorId: string, ruleId: string, input: DetectionRuleUpdateInput, correlationId: string) {
  if (input.ownerId) {
    const owner = await findIamUserById(scope, input.ownerId);
    if (!owner?.active || !hasPermission(owner.role, "detections.view")) {
      throw new Error("Detection rule owner must be an active account with detection visibility in this scope.");
    }
  }
  let materialVersionCreated = false;
  const updated = await withDetectionRuleTransaction(scope, async (repository) => {
    const current = await repository.load(ruleId, true);
    if (current.currentVersion !== input.expectedVersion) throw new DetectionRuleVersionConflictError(input.expectedVersion, current.currentVersion);
    if (current.state === "deprecated") throw new Error("Deprecated rules are immutable.");
    const configChanged = Boolean(input.config && Object.keys(input.config).length);
    const metadataChanged = (input.name !== undefined && input.name !== current.name)
      || (input.description !== undefined && input.description !== current.description)
      || (input.ownerId !== undefined && input.ownerId !== current.ownerId);
    if (!configChanged && !metadataChanged) throw new Error("Detection rule update contains no changes.");
    const updatedAt = new Date().toISOString();
    const config = { ...current, ...(input.config ?? {}) };
    if (configChanged) validateDetectionRuleConfig(config);
    const state = configChanged ? current.state === "enabled" ? "disabled" : "draft" : current.state;
    const rule: DetectionRule = {
      ...current, ...input.config, name: input.name ?? current.name, description: input.description ?? current.description,
      ownerId: input.ownerId ?? current.ownerId, state, currentVersion: current.currentVersion + (configChanged ? 1 : 0),
      lastValidatedAt: configChanged ? undefined : current.lastValidatedAt,
      lastValidatedVersion: configChanged ? undefined : current.lastValidatedVersion,
      lastBacktestAt: configChanged ? undefined : current.lastBacktestAt,
      lastBacktestVersion: configChanged ? undefined : current.lastBacktestVersion,
      nextRunAt: state === "enabled" ? nextRunAt(input.config?.scheduleMinutes ?? current.scheduleMinutes) : undefined,
      lastError: configChanged ? undefined : current.lastError,
      lifecycleHistory: state !== current.state ? lifecycle(current, state, actorId, "Material rule edit requires re-validation", updatedAt) : current.lifecycleHistory,
      updatedAt,
    };
    await repository.persist(rule);
    if (configChanged) {
      await repository.recordVersion(rule, actorId, input.changeSummary);
      materialVersionCreated = true;
    }
    return rule;
  });
  await auditAgentControlPlaneEvent({
    ...scope,
    type: materialVersionCreated ? "soc.detection_rule.version.created" : "soc.detection_rule.metadata.updated",
    actorId, actorType: "user", targetId: ruleId, correlationId, outcome: "success",
    details: { version: updated.currentVersion, state: updated.state, expectedVersion: input.expectedVersion, changeSummary: input.changeSummary },
  });
  return updated;
}

export async function backtestDetectionRule(scope: EntityScope, actorId: string, ruleId: string, correlationId: string, windowHours?: number) {
  const rule = await loadDetectionRule(scope, ruleId);
  assertLifecycleAction(rule, "backtest");
  validateDetectionRuleConfig(rule);
  const started = Date.now();
  const window = Math.min(windowHours ?? rule.lookbackHours, 168);
  const result = await runHuntingQuery(scope, { ...rule.query, timeRangeHours: window }, actorId, correlationId, rule.sourceHuntId);
  if (result.coverage.completeness !== "complete") throw new Error(`HUNT_QUERY_INCOMPLETE: detection backtest requires complete declared coverage (${result.coverage.reasons.join(", ")}).`);
  const evaluation = evaluateDetectionRows(rule, result.rows);
  const createdAt = new Date().toISOString();
  const record: DetectionRuleBacktest = {
    ...scope, id: createAgentControlPlaneId("detection_backtest"), ruleId, ruleVersion: rule.currentVersion,
    actorId, windowHours: window, rawRowCount: evaluation.rawRowCount, eligibleRowCount: evaluation.eligibleRowCount,
    excludedRowCount: evaluation.excludedRowCount, matchCount: evaluation.matchCount, distinctDevices: evaluation.distinctDevices,
    distinctUsers: evaluation.distinctUsers, durationMs: Math.max(0, Date.now() - started),
    volumeState: evaluation.excessive ? "excessive" : "normal",
    examples: evaluation.groups.slice(0, 10).map((group) => ({ key: group.key, count: group.count, deviceId: group.deviceId, userId: group.userId, evidenceEventIds: group.evidenceEventIds })),
    createdAt,
  };
  await withDetectionRuleTransaction(scope, async (repository) => {
    await repository.insertBacktest(record);
    const current = await repository.load(ruleId, true);
    if (current.currentVersion === rule.currentVersion) {
      await repository.persist({ ...current, health: backtestHealth(record), lastBacktestAt: createdAt, lastBacktestVersion: current.currentVersion, lastError: undefined, updatedAt: createdAt });
    }
  });
  return record;
}

async function transitionWithoutBacktest(scope: EntityScope, actorId: string, ruleId: string, action: Exclude<DetectionRuleAction, "backtest" | "test">) {
  return withDetectionRuleTransaction(scope, async (repository) => {
    let rule = await repository.load(ruleId, true);
    assertLifecycleAction(rule, action);
    const at = new Date().toISOString();
    if (action === "validate") {
      validateDetectionRuleConfig(rule);
      rule = { ...rule, state: "validated", lastValidatedAt: at, lastValidatedVersion: rule.currentVersion, lastError: undefined, lifecycleHistory: lifecycle(rule, "validated", actorId, "Query and rule contract validated", at), updatedAt: at };
    } else if (action === "enable") {
      if (rule.lastValidatedVersion !== rule.currentVersion) throw new Error("Validate the current rule version before enabling it.");
      if (rule.lastBacktestVersion !== rule.currentVersion) throw new Error("Backtest the current rule version before enabling it.");
      if (["query_failing", "excessive_volume"].includes(rule.health)) throw new Error("Rule health blocks enablement. Resolve query or volume issues first.");
      rule = { ...rule, state: "enabled", nextRunAt: at, lifecycleHistory: lifecycle(rule, "enabled", actorId, "Rule enabled after validation and backtest", at), updatedAt: at };
    } else if (action === "disable") {
      rule = { ...rule, state: "disabled", nextRunAt: undefined, lifecycleHistory: lifecycle(rule, "disabled", actorId, "Rule disabled by operator", at), updatedAt: at };
    } else if (action === "deprecate") {
      rule = { ...rule, state: "deprecated", nextRunAt: undefined, lifecycleHistory: lifecycle(rule, "deprecated", actorId, "Rule deprecated and removed from scheduling", at), updatedAt: at };
    }
    await repository.persist(rule);
    return rule;
  });
}

export async function transitionDetectionRule(scope: EntityScope, actorId: string, ruleId: string, action: DetectionRuleAction, correlationId: string, windowHours?: number) {
  if (action === "backtest") return backtestDetectionRule(scope, actorId, ruleId, correlationId, windowHours);
  let rule: DetectionRule;
  if (action === "test") {
    const before = await loadDetectionRule(scope, ruleId);
    assertLifecycleAction(before, "test");
    if (before.lastValidatedVersion !== before.currentVersion) throw new Error("Validate the current rule version before testing it.");
    await backtestDetectionRule(scope, actorId, ruleId, correlationId, windowHours);
    rule = await withDetectionRuleTransaction(scope, async (repository) => {
      const current = await repository.load(ruleId, true);
      if (current.currentVersion !== before.currentVersion || current.lastBacktestVersion !== current.currentVersion) throw new Error("Rule changed during testing. Refresh and test the current version again.");
      const at = new Date().toISOString();
      const testing = { ...current, state: "testing" as const, lifecycleHistory: lifecycle(current, "testing", actorId, "Backtest completed in test lifecycle", at), updatedAt: at };
      await repository.persist(testing);
      return testing;
    });
  } else {
    rule = await transitionWithoutBacktest(scope, actorId, ruleId, action);
  }
  await auditAgentControlPlaneEvent({
    ...scope, type: `soc.detection_rule.${action}`, actorId, actorType: "user", targetId: ruleId,
    correlationId, outcome: "success", details: { state: rule.state, version: rule.currentVersion },
  });
  return rule;
}

export async function getDetectionRuleDetail(scope: EntityScope, ruleId: string) {
  return loadDetectionRuleDetailRecords(scope, ruleId);
}

export async function getDetectionEngineeringOverview(scope: EntityScope, actorId: string): Promise<DetectionEngineeringOverview> {
  const [savedHunts, rules, evidence, efficacyRuns] = await Promise.all([
    listSavedHunts(scope, actorId),
    listDetectionRules(scope),
    loadDetectionEvidenceOverview(scope),
    listDetectionEfficacyRuns(scope, 20),
  ]);
  return {
    generatedAt: new Date().toISOString(),
    savedHunts: savedHunts.map((hunt) => ({ id: hunt.id, name: hunt.name, description: hunt.description, ownerId: hunt.ownerId, visibility: hunt.visibility, query: hunt.query, updatedAt: hunt.updatedAt })),
    rules, recentBacktests: evidence.backtests, recentRuns: evidence.runs, efficacyRuns,
    summary: {
      savedHunts: savedHunts.length, rules: rules.length,
      enabled: rules.filter((rule) => rule.state === "enabled").length,
      unhealthy: rules.filter((rule) => ["query_failing", "excessive_volume", "no_data"].includes(rule.health)).length,
    },
  };
}
