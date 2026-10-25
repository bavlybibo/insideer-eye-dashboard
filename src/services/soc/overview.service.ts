import "server-only";

import { getSocFleet } from "@/services/soc/fleet.service";
import { getSocDetectionQueue } from "@/services/soc/detection.service";
import { getSocIncidentQueue } from "@/services/soc/incident.service";
import { listFleetResponseCampaigns } from "@/services/soc/response.service";
import { listPolicyRollouts } from "@/services/soc/policy.service";
import { listHuntingRuns, listSavedHunts } from "@/services/agent-hunting.service";
import { getSocAuditCenter } from "@/services/soc/audit.service";
import type { EntityScope } from "@/types/tenancy";

export async function getSocOverview(scope: EntityScope, actorId: string) {
  const [fleet, detections, incidents, campaigns, rollouts, savedHunts, huntRuns, audit] = await Promise.all([
    getSocFleet(scope),
    getSocDetectionQueue(scope),
    getSocIncidentQueue(scope),
    listFleetResponseCampaigns(scope, 25),
    listPolicyRollouts(scope),
    listSavedHunts(scope, actorId),
    listHuntingRuns(scope, 25),
    getSocAuditCenter(scope, { limit: 100 }),
  ]);
  return {
    generatedAt: new Date().toISOString(),
    fleet,
    detections,
    incidents,
    campaigns,
    rollouts,
    savedHunts,
    huntRuns,
    audit,
  };
}
