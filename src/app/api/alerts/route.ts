import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { enrichOperationalAlertsWithIdentity } from "@/services/operational-alert-identity.service";
import { listOperationalAlerts } from "@/services/operational-alert.service";
import { getUserManagementData } from "@/services/user.service";

export async function GET(request: Request) {
  const auth = await authorizeApi("incidents.view", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const [center, directory] = await Promise.all([
    listOperationalAlerts(auth.scope),
    getUserManagementData(auth.scope),
  ]);
  return apiOk(enrichOperationalAlertsWithIdentity(center, directory.users), {
    scope: auth.scope,
    correlationId: getCorrelationId(request),
    source: "backend-core",
  });
}
