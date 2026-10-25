import "server-only";

import { getIntegrationDeliverySummary } from "@/services/data-fabric/egress";
import { getIntegrationEventSummary } from "@/services/data-fabric/ingestion";
import { listIntegrationConnectors } from "@/services/data-fabric/connectors";
import { INTEGRATION_TEMPLATES } from "@/services/data-fabric/catalog";
import { getOpenTelemetryPosture } from "@/services/data-fabric/observability";
import type { IntegrationWorkspace } from "@/types/data-fabric";
import type { EntityScope } from "@/types/tenancy";

export async function getIntegrationWorkspace(scope: EntityScope): Promise<IntegrationWorkspace> {
  const [connectors, eventSummary, deliverySummary] = await Promise.all([
    listIntegrationConnectors(scope),
    getIntegrationEventSummary(scope),
    getIntegrationDeliverySummary(scope),
  ]);
  return { connectors, templates: [...INTEGRATION_TEMPLATES], eventSummary, deliverySummary, observability: getOpenTelemetryPosture() };
}
