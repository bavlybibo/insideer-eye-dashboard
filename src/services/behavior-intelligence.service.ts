import "server-only";
import { getTenantAuthRegistry } from "@/lib/auth/tenant-context";
import { getAgentControlPlaneRepository } from "@/repositories/agent-control-plane.repository.factory";
import { calculateAgentStatus } from "@/lib/agents/status";
import { createHash } from "node:crypto";
import { behaviorModel, calculateBehaviorFeatures, type BehaviorScope } from "@/lib/behavior-intelligence/features";
import { aggregateBehaviorDay } from "@/lib/behavior-intelligence/telemetry";
import {
  experimentalWindowIdentity,
  prepareExperimentalWindow,
  validateExperimentalWindow,
  type ExperimentalWindow,
} from "@/lib/behavior-intelligence/experimental-window";
import * as repository from "@/repositories/behavior-intelligence.repository";
import { predictBehavior, type InferenceRequest } from "@/services/behavior-intelligence/inference";
export async function getBehaviorWorkspace(scope: BehaviorScope, summaryOnly = false) {
  const model = {
    ...behaviorModel,
    analysisEnabled: process.env.BEHAVIOR_ANALYSIS_ENABLED === "1",
    enabled: process.env.BEHAVIOR_INFERENCE_ENABLED === "1",
    configured: Boolean(process.env.BEHAVIOR_PYTHON && process.env.BEHAVIOR_MODEL_DIR),
  };
  let endpoints: {
    id: string;
    deviceId: string;
    platform: string;
    hostname: string;
    collection: { id: string; state: string; coverage: string }[];
    status: string;
    lastHeartbeatAt?: string;
    telemetryState: string;
  }[] = [];
  try {
    if (summaryOnly) return { status: "available" as const, model, endpoints, ...(await repository.behaviorWorkspace(scope, true)) };
    const agents = await getAgentControlPlaneRepository().listAgents(scope, 500);
    endpoints = agents.map((a) => ({
      id: a.id,
      deviceId: a.deviceId,
      platform: a.os,
      hostname: a.hostname,
      collection: a.sensorStates.map((s) => ({ id: s.id, state: s.state, coverage: s.quality?.coverage ?? "unknown" })),
      status: calculateAgentStatus(a),
      lastHeartbeatAt: a.lastHeartbeatAt,
      telemetryState: !a.enabled || !a.lastHeartbeatAt ? "not_available"
        : calculateAgentStatus(a) === "offline" && a.telemetryState === "streaming" ? "delayed" : a.telemetryState,
    }));
    return { status: "available" as const, model, endpoints, ...(await repository.behaviorWorkspace(scope)) };
  } catch (error) {
    const code = (error as { code?: string }).code;
    return {
      status: "unavailable" as const,
      reason: code === "42P01" ? "schema_not_initialized" : "storage_unavailable",
      model,
      endpoints,
      analyses: [],
      bindings: [],
      reviews: [],
    };
  }
}
export async function prepareBehaviorDay(scope: BehaviorScope, userId: string, date: string) {
  if (process.env.BEHAVIOR_ANALYSIS_ENABLED !== "1") throw new Error("BEHAVIOR_ANALYSIS_DISABLED");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date))) throw new Error("BEHAVIOR_INVALID_DATE");
  const sources = await repository.behaviorDaySources(scope, userId, date);
  const daily = aggregateBehaviorDay(
    scope,
    userId,
    date,
    "Etc/UTC",
    new Date().toISOString(),
    sources.events,
    sources.bindings,
    sources.coverage,
  );
  if (!daily.row.closed) throw new Error("BEHAVIOR_DAY_NOT_CLOSED");
  const features = calculateBehaviorFeatures(daily.row, sources.history);
  const identity = {
    scope,
    userId,
    date,
    model: behaviorModel.modelSha256,
    dailyInput: daily.inputSha256,
    history: sources.historyInputs,
    features,
  };
  const id = "behavior_" + createHash("sha256").update(JSON.stringify(identity)).digest("hex");
  return repository.recordBehaviorPreparation(scope, {
    id,
    userId,
    date,
    modelSha256: behaviorModel.modelSha256,
    inputSha256: id.slice(9),
    dailyInputSha256: daily.inputSha256,
    daily: daily,
    analysis: {
      ...scope,
      userId,
      date,
      provenance:
        sources.events.length > 0 &&
        sources.events.every((event) => event.metadata.collectionPurpose === "controlled_native_validation")
          ? "controlled_native_telemetry"
          : "native_telemetry",
      model: behaviorModel,
      features,
      coverage: daily.row.coverage,
      endpointIds: daily.row.endpointIds,
      evidenceIds: daily.row.evidenceIds,
      observedCounts: daily.observedCounts,
      limitations: daily.limitations,
      uncertainty: "Development validation only; production generalization and held-out test performance unverified.",
    },
    ready: features.status === "ready",
  });
}
export async function prepareBehaviorExperiment(scope: BehaviorScope, userId: string, window: ExperimentalWindow) {
  if (process.env.BEHAVIOR_ANALYSIS_ENABLED !== "1") throw new Error("BEHAVIOR_ANALYSIS_DISABLED");
  const now = new Date().toISOString();
  const identity = experimentalWindowIdentity(scope, userId, window, now);
  const endpoint = await getAgentControlPlaneRepository().getAgentByDeviceId(scope, identity.window.deviceId);
  if (!endpoint) throw new Error("BEHAVIOR_EXPERIMENT_ENDPOINT_NOT_FOUND");
  return repository.recordBehaviorExperiment(
    scope,
    {
      ...identity,
      userId,
      analysis: {
        ...scope,
        userId,
        date: identity.date,
        provenance: "experimental_native_window",
        model: behaviorModel,
        window: identity.window,
        availableAt: identity.availableAt,
        productionAlertSuppressed: true,
        features: {
          status: "pending_source_validation",
          experimentalHistorySelection: "zero_prior_actual_observed_daily_inputs",
        },
        limitations: [
          "Experimental bounded native window. Complete retained native coverage and zero prior actual observed daily inputs must be verified at execution. Production alerts and responses are suppressed.",
        ],
      },
    },
    endpoint.os,
  );
}
export async function executeBehaviorJob(scope: BehaviorScope, id: string) {
  if (process.env.BEHAVIOR_INFERENCE_ENABLED !== "1") throw new Error("BEHAVIOR_INFERENCE_DISABLED");
  const claim = await repository.claimBehaviorAnalysis(scope, id);
  if (!claim) {
    const existing = await repository.getBehaviorAnalysis(scope, id);
    if (!existing) throw new Error("BEHAVIOR_ANALYSIS_NOT_FOUND");
    return { id, status: existing.state === "running" ? "busy" : existing.state };
  }
  let prepared: Record<string, unknown> = {};
  try {
    const experimental = claim.analysis.record.provenance === "experimental_native_window";
    if (experimental) {
      const now = new Date().toISOString();
      const window = validateExperimentalWindow(claim.analysis.record.window, now);
      const identity = experimentalWindowIdentity(scope, claim.analysis.user_id, window, now);
      if (
        identity.id !== id ||
        (claim.analysis.record.model as Record<string, unknown>)?.modelSha256 !== behaviorModel.modelSha256
      )
        throw new Error("BEHAVIOR_MODEL_SCHEMA_MISMATCH");
      const endpoint = await getAgentControlPlaneRepository().getAgentByDeviceId(scope, window.deviceId);
      if (!endpoint) throw new Error("BEHAVIOR_EXPERIMENT_ENDPOINT_NOT_FOUND");
      const sources = await repository.behaviorWindowSources(scope, claim.analysis.user_id, window, endpoint.os);
      prepared = prepareExperimentalWindow(
        scope,
        claim.analysis.user_id,
        window,
        new Date().toISOString(),
        endpoint.os,
        sources,
      );
    }
    const features = (experimental ? prepared.features : claim.analysis.record.features) as {
      status: string;
      vector: number[];
      vectorSha256: string;
    };
    if (features.status !== "ready") throw new Error("BEHAVIOR_FEATURES_NOT_READY");
    const request: InferenceRequest = {
      schemaSha256: behaviorModel.schemaSha256,
      vectorSha256: features.vectorSha256,
      features: features.vector,
    };
    const rawPrediction = await predictBehavior(request);
    const prediction = experimental
      ? { ...rawPrediction, experimentalThresholdExceeded: rawPrediction.alert, alert: false }
      : rawPrediction;
    await repository.finishBehaviorAnalysis(
      scope,
      id,
      claim.token,
      { ...prepared, prediction, analyzedAt: new Date().toISOString() },
      false,
    );
    return { id, status: "completed" };
  } catch (error) {
    const reason =
      error instanceof Error && /^BEHAVIOR_[A-Z_]+$/.test(error.message) ? error.message : "BEHAVIOR_INFERENCE_FAILED";
    await repository.finishBehaviorAnalysis(
      scope,
      id,
      claim.token,
      { ...prepared, failure: { reason, at: new Date().toISOString() } },
      true,
    );
    return { id, status: "failed", reason };
  }
}

export async function prepareScheduledBehaviorDays() {
  if (process.env.BEHAVIOR_ANALYSIS_ENABLED !== "1" || process.env.BEHAVIOR_AUTO_PREPARE_ENABLED !== "1")
    return { status: "disabled", prepared: 0 };
  const scopes = [
    ...new Map(
      getTenantAuthRegistry().map((s) => [
        JSON.stringify([s.tenantId, s.organizationId, s.environmentId]),
        {
          tenantId: s.tenantId,
          organizationId: s.organizationId,
          environmentId: s.environmentId,
        },
      ]),
    ).values(),
  ];
  if (!scopes.length) return { status: "no_authorized_scopes", prepared: 0 };
  // Bound work per cycle. A day over the evidence budget must never strand
  // other subjects or exhaust the HTTP scheduler deadline on every tick.
  const scope = scopes[Math.floor(Date.now() / 60000) % scopes.length];
  const due = await repository.eligibleBehaviorUserDays(scope);
  if (!due.length) return { status: "observed", prepared: 0 };
  const cycle = Math.floor(Date.now() / 60000 / scopes.length);
  const row = due[cycle % due.length];
  await prepareBehaviorDay(scope, row.user_id, row.analysis_date);
  return { status: "observed", prepared: 1 };
}
