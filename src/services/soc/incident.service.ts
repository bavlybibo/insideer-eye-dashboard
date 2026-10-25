import "server-only";

import { getIncidentById, getIncidentCenterData } from "@/services/incident.service";
import { getInvestigationGraph, getInvestigationTimeline } from "@/services/agent-hunting.service";
import { loadSocIncidentContext } from "@/repositories/soc/incident-context.repository";
import { getIncidentEntityExposureGraph } from "@/services/soc/entity-graph.service";
import { getIncidentCaseWorkspace } from "@/services/soc/incident-case.service";
import type { EntityScope } from "@/types/tenancy";

export async function getSocIncidentQueue(scope: EntityScope) {
  return getIncidentCenterData(scope);
}

export async function getSocIncidentWorkspace(scope: EntityScope, incidentId: string) {
  const incident = await getIncidentById(incidentId, scope);
  if (!incident) return null;

  const context = await loadSocIncidentContext(scope, incidentId);
  const causalityId = context.causalityId;
  const eventIds = context.eventIds;
  const relatedDeviceId =
    context.incident?.relatedDeviceId ?? incident.entities.find((entity) => entity.type === "device")?.id;
  const relatedUserId =
    context.incident?.relatedUserId ?? incident.entities.find((entity) => entity.type === "user")?.id;

  const [timeline, graph, entityGraph, caseWorkspace] = await Promise.all([
    causalityId ? getInvestigationTimeline(scope, causalityId) : Promise.resolve(undefined),
    causalityId ? getInvestigationGraph(scope, causalityId) : Promise.resolve(undefined),
    getIncidentEntityExposureGraph(scope, {
      eventIds,
      causalityId,
      deviceId: relatedDeviceId,
      userId: relatedUserId,
      windowHours: 168,
      maxNodes: 180,
    }),
    getIncidentCaseWorkspace(scope, incidentId),
  ]);

  return { incident, causalityId, caseWorkspace, investigation: { timeline, graph, entityGraph } };
}
