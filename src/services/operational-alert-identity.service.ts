import "server-only";

import type { OperationalAlertCenterData } from "@/types/operational-alert";
import type { DirectoryUser } from "@/types/user-management";

function resolveAlertUser(userId: string | undefined, users: DirectoryUser[]) {
  if (!userId) return undefined;
  return users.find((user) => user.id === userId)
    ?? users.find((user) => user.identityContext?.endpointUserKeys.includes(userId));
}

export function enrichOperationalAlertsWithIdentity(
  center: OperationalAlertCenterData,
  users: DirectoryUser[],
): OperationalAlertCenterData {
  return {
    ...center,
    alerts: center.alerts.map((alert) => {
      const user = resolveAlertUser(alert.userId, users);
      if (!user) return alert;
      return {
        ...alert,
        userCanonicalId: user.id,
        userDisplayName: user.name,
        userAuthority: user.identityContext?.authority ?? "endpoint_only",
        userLinkState: user.identityContext?.linkState ?? "unlinked",
      };
    }),
  };
}
