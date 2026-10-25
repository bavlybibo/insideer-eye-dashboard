import "server-only";

import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import { calculateExposurePriority } from "@/services/exposure-remediation/priority";
import { remediationProviderPosture } from "@/services/remediation/provider-auth";
import type {
  ExposureAssessmentResponse,
  ProviderSignalState,
  SoftwareExposureFinding,
} from "@/types/agent-control-plane";
import type {
  ExposureBacklogItem,
  ExposureControlState,
  ExposureReachability,
  ExposureRemediationObjective,
  ExposureRemediationWorkspace,
} from "@/types/exposure-remediation";
import type { PatchCatalogItem, RemediationCampaign } from "@/types/remediation";
import type { EntityScope } from "@/types/tenancy";

type AssessmentRow = { agent_id: string; device_id: string; assessed_at: string; record: ExposureAssessmentResponse };
type AgentRow = { id: string; device_id: string };
type Criticality = "tier0" | "tier1" | "tier2" | "tier3" | "unclassified";
type CriticalityRow = { entity_id: string; criticality: Criticality };
type NetworkRow = { device_id: string; listener: boolean; connected: boolean };
type ObjectiveRow = { record: ExposureRemediationObjective };
type CampaignRow = { exposure_objective_id: string; record: RemediationCampaign };

type FindingObservation = {
  agentId: string;
  deviceId: string;
  assessedAt: string;
  finding: SoftwareExposureFinding;
  criticality: Criticality;
  reachability: ExposureReachability;
};

function reachability(row?: NetworkRow): ExposureReachability {
  if (row?.listener) return "listener_observed";
  if (row?.connected) return "network_observed";
  return "unknown";
}

function aggregateSignal(states: ProviderSignalState[]): ProviderSignalState {
  if (!states.length) return "unavailable";
  if (states.every((state) => state === "available")) return "available";
  if (states.every((state) => state === "unavailable")) return "unavailable";
  if (states.every((state) => state === "available" || state === "stale")) return "stale";
  return "partial";
}

function kevState(findings: SoftwareExposureFinding[]) {
  if (findings.some((finding) => finding.knownExploited || finding.kevStatus === "confirmed")) return "confirmed" as const;
  if (findings.length && findings.every((finding) => finding.kevStatus === "not_listed")) return "not_listed" as const;
  if (findings.some((finding) => finding.kevStatus === "unavailable")) return "unavailable" as const;
  if (findings.some((finding) => finding.kevStatus === "stale_unknown")) return "stale_unknown" as const;
  return "unavailable" as const;
}

function epssState(findings: SoftwareExposureFinding[]) {
  if (findings.some((finding) => finding.epssStatus === "available")) return "available" as const;
  if (findings.some((finding) => finding.epssStatus === "stale")) return "stale" as const;
  if (findings.length && findings.every((finding) => finding.epssStatus === "not_scored")) return "not_scored" as const;
  return "unavailable" as const;
}

function actionability(patches: PatchCatalogItem[], executionAvailable: boolean) {
  if (!patches.length) return "patch_unavailable" as const;
  const trusted = patches.some((patch) => patch.trust.sourceVerified && (!patch.trust.packageLocator || Boolean(patch.trust.sha256)));
  if (!trusted) return "patch_untrusted" as const;
  if (!executionAvailable) return "provider_unavailable" as const;
  return "ready" as const;
}

function effectiveObjective(
  objective: ExposureRemediationObjective | undefined,
  campaign: RemediationCampaign | undefined,
): ExposureRemediationObjective | undefined {
  if (!objective) return undefined;
  const exceptionExpired = ["deferred", "risk_accepted"].includes(objective.state)
    && Boolean(objective.exceptionExpiresAt)
    && new Date(objective.exceptionExpiresAt!).getTime() <= Date.now();
  if (["verified", "deferred", "risk_accepted"].includes(objective.state) || !campaign) {
    return { ...objective, exceptionExpired };
  }
  const state = campaign.state === "draft" || campaign.state === "assessing" || campaign.state === "awaiting_approval"
    ? "planned"
    : campaign.state === "approved" || campaign.state === "deploying" || campaign.state === "paused"
      ? "in_progress"
      : campaign.state === "verifying" || campaign.state === "completed"
        ? "verification_pending"
        : "open";
  return { ...objective, state, exceptionExpired };
}

function overallReachability(observations: FindingObservation[]): ExposureReachability {
  if (observations.some((entry) => entry.reachability === "listener_observed")) return "listener_observed";
  if (observations.some((entry) => entry.reachability === "network_observed")) return "network_observed";
  return "unknown";
}

function aggregateCve(
  cveId: string,
  observations: FindingObservation[],
  patches: PatchCatalogItem[],
  objective: ExposureRemediationObjective | undefined,
  campaign: RemediationCampaign | undefined,
  executionAvailable: boolean,
): ExposureBacklogItem {
  const findings = observations.map((entry) => entry.finding);
  const epssProbability = findings.reduce<number | null>(
    (best, finding) => typeof finding.epssProbability === "number" ? Math.max(best ?? 0, finding.epssProbability) : best,
    null,
  );
  const epssPercentile = findings.reduce<number | null>(
    (best, finding) => typeof finding.epssPercentile === "number" ? Math.max(best ?? 0, finding.epssPercentile) : best,
    null,
  );
  const kevStatus = kevState(findings);
  const epssStatus = epssState(findings);
  const knownExploited = findings.some((finding) => finding.knownExploited || finding.kevStatus === "confirmed");
  const ransomwareObserved = findings.some((finding) => finding.ransomwareObserved);
  const exploitAvailable = findings.some((finding) => finding.exploitAvailable);
  const controlState: ExposureControlState = objective?.controlState ?? "unknown";

  // Score each applicable endpoint independently, then take the highest contextual priority.
  // This prevents mixing Tier-0 criticality from one device with reachability observed on another.
  const endpointPriorities = observations.map((entry) => calculateExposurePriority({
    knownExploited,
    kevStatus,
    ransomwareObserved,
    exploitAvailable,
    epssProbability,
    epssStatus,
    criticality: entry.criticality,
    reachability: entry.reachability,
    controlState,
  }));
  const priority = endpointPriorities.sort((left, right) => right.score - left.score)[0]!;
  const severityOrder = { critical: 5, high: 4, medium: 3, low: 2, unknown: 1 } as const;
  const severity = findings
    .map((finding) => finding.severity.toLowerCase())
    .sort((left, right) => (severityOrder[right as keyof typeof severityOrder] ?? 0) - (severityOrder[left as keyof typeof severityOrder] ?? 0))[0] ?? "unknown";
  const governedObjective = effectiveObjective(objective, campaign);

  return {
    cveId,
    severity,
    priority,
    affectedEndpointCount: new Set(observations.map((entry) => entry.deviceId)).size,
    criticalEndpointCount: new Set(
      observations.filter((entry) => entry.criticality === "tier0" || entry.criticality === "tier1").map((entry) => entry.deviceId),
    ).size,
    knownExploited,
    kevStatus,
    ransomwareObserved,
    exploitAvailable,
    epssProbability,
    epssPercentile,
    epssStatus,
    reachability: overallReachability(observations),
    patchCandidates: patches,
    actionability: actionability(patches, executionAvailable),
    affectedAgentIds: [...new Set(observations.map((entry) => entry.agentId))].slice(0, 1000),
    lastAssessedAt: observations.map((entry) => entry.assessedAt).sort().at(-1) ?? new Date(0).toISOString(),
    objective: governedObjective,
    campaign,
  };
}

export async function getExposureRemediationWorkspace(scope: EntityScope): Promise<ExposureRemediationWorkspace> {
  const sql = getPostgresClient();
  const [assessmentRows, agents, criticalityRows, networkRows, patchRows, objectiveRows, campaignRows, ownerRows] = await withRlsScope(sql, scope, (tx) => Promise.all([
    tx<AssessmentRow[]>`select distinct on (agent_id) agent_id, device_id, assessed_at, record from agent_exposure_assessments order by agent_id, assessed_at desc limit 5000`,
    tx<AgentRow[]>`select id, device_id from managed_agents limit 5000`,
    tx<CriticalityRow[]>`select entity_id, criticality from soc_entity_criticality where entity_type='device' limit 5000`,
    tx<NetworkRow[]>`select record->>'deviceId' as device_id, bool_or(event_type='network_listener') as listener, bool_or(event_type='network_connection') as connected from telemetry_events where occurred_at >= now() - interval '24 hours' and event_type in ('network_listener','network_connection') group by record->>'deviceId' limit 5000`,
    tx<{ record: PatchCatalogItem }[]>`select record from remediation_patch_catalog where state='available' order by release_at desc limit 2000`,
    tx<ObjectiveRow[]>`select record from exposure_remediation_objectives order by priority_score desc, due_at asc limit 2000`,
    tx<CampaignRow[]>`select exposure_objective_id, record from remediation_campaigns where exposure_objective_id is not null order by updated_at desc limit 2000`,
    tx<{ id: string; display_name: string; email: string }[]>`select id, display_name, email from iam_users where active=true and role in ('super_admin','it_admin','soc_analyst','it_operator') order by display_name limit 250`,
  ]));

  const criticality = new Map(criticalityRows.map((row) => [row.entity_id, row.criticality]));
  const network = new Map(networkRows.filter((row) => row.device_id).map((row) => [row.device_id, row]));
  const agentSet = new Set(agents.map((agent) => agent.id));
  const observations = new Map<string, FindingObservation[]>();
  const kevSignals: ProviderSignalState[] = [];
  const epssSignals: ProviderSignalState[] = [];

  for (const row of assessmentRows) {
    if (!agentSet.has(row.agent_id)) continue;
    kevSignals.push(row.record.signalHealth?.cisaKev ?? "unavailable");
    epssSignals.push(row.record.signalHealth?.epss ?? "unavailable");
    for (const finding of row.record.findings ?? []) {
      const cveId = finding.cveId.toUpperCase();
      const list = observations.get(cveId) ?? [];
      list.push({
        agentId: row.agent_id,
        deviceId: row.device_id,
        assessedAt: row.assessed_at,
        finding,
        criticality: criticality.get(row.device_id) ?? "unclassified",
        reachability: reachability(network.get(row.device_id)),
      });
      observations.set(cveId, list);
    }
  }

  const patchesByCve = new Map<string, PatchCatalogItem[]>();
  for (const row of patchRows) {
    for (const cve of row.record.cveIds) {
      const key = cve.toUpperCase();
      patchesByCve.set(key, [...(patchesByCve.get(key) ?? []), row.record]);
    }
  }
  const objectiveByCve = new Map(objectiveRows.map((row) => [row.record.cveId.toUpperCase(), row.record]));
  const campaignByObjective = new Map<string, RemediationCampaign>();
  for (const row of campaignRows) {
    if (!campaignByObjective.has(row.exposure_objective_id)) campaignByObjective.set(row.exposure_objective_id, row.record);
  }

  const provider = remediationProviderPosture();
  const backlog = [...observations.entries()]
    .map(([cveId, rows]) => {
      const objective = objectiveByCve.get(cveId);
      return aggregateCve(
        cveId,
        rows,
        patchesByCve.get(cveId) ?? [],
        objective,
        objective ? campaignByObjective.get(objective.id) : undefined,
        provider.executionAvailable,
      );
    })
    .sort((left, right) => right.priority.score - left.priority.score || right.criticalEndpointCount - left.criticalEndpointCount || left.cveId.localeCompare(right.cveId));

  const affectedDevices = new Set<string>();
  const criticalAffectedDevices = new Set<string>();
  for (const rows of observations.values()) {
    for (const row of rows) {
      affectedDevices.add(row.deviceId);
      if (row.criticality === "tier0" || row.criticality === "tier1") criticalAffectedDevices.add(row.deviceId);
    }
  }
  const objectives = objectiveRows.map((row) => effectiveObjective(row.record, campaignByObjective.get(row.record.id)) ?? row.record);
  const now = Date.now();

  return {
    generatedAt: new Date().toISOString(),
    provider: { executionAvailable: provider.executionAvailable, detail: provider.detail },
    signalHealth: { cisaKev: aggregateSignal(kevSignals), epss: aggregateSignal(epssSignals) },
    summary: {
      prioritizedCves: backlog.length,
      affectedEndpoints: affectedDevices.size,
      confirmedKev: backlog.filter((item) => item.knownExploited).length,
      criticalAffectedEndpoints: criticalAffectedDevices.size,
      overdueObjectives: objectives.filter((objective) => {
        const exceptionExpired = objective.exceptionExpired ?? false;
        return (exceptionExpired || !["verified", "risk_accepted"].includes(objective.state)) && new Date(objective.dueAt).getTime() < now;
      }).length,
      verifiedObjectives: objectives.filter((objective) => objective.state === "verified").length,
    },
    owners: ownerRows.map((row) => ({ id: row.id, name: row.display_name, email: row.email })),
    backlog,
  };
}

export async function getCurrentExposureItem(scope: EntityScope, cveId: string) {
  const workspace = await getExposureRemediationWorkspace(scope);
  return workspace.backlog.find((item) => item.cveId === cveId.toUpperCase());
}
