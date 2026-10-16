import "server-only";

import { listOperationalAlerts, updateOperationalAlert } from "@/services/operational-alert.service";
import type { OperationalAlertStatus } from "@/types/operational-alert";
import type { EntityScope } from "@/types/tenancy";

export async function getSocDetectionQueue(scope: EntityScope) {
  const data = await listOperationalAlerts(scope, 20_000);
  return {
    ...data,
    alerts: data.alerts.slice(0, 500),
    queueModel: "deduplicated_provider_observed_alerts" as const,
  };
}

export function updateSocDetection(input: {
  scope: EntityScope;
  fingerprint: string;
  status: OperationalAlertStatus;
  actorId: string;
  ownerId?: string;
  note?: string;
  suppressedUntil?: string;
  incidentId?: string;
  correlationId: string;
}) {
  return updateOperationalAlert(input);
}
