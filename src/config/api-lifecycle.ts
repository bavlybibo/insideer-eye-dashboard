export const API_DEPRECATION_SUNSET = "Tue, 10 Nov 2026 00:00:00 GMT" as const;

export const apiLifecycle = {
  agentEnrollmentAlias: {
    status: "deprecated",
    method: "POST",
    path: "/api/agents",
    successor: "/api/agents/enrollments",
    sunset: API_DEPRECATION_SUNSET,
    reason: "Enrollment creation moved to the explicit enrollments collection; GET /api/agents remains the fleet workspace endpoint.",
  },
  networkSensorAction: {
    status: "deprecated",
    method: "POST",
    path: "/api/network/sensors/{sensorId}/actions",
    successor: "/api/policies",
    sunset: API_DEPRECATION_SUNSET,
    reason: "Network sensor behavior is governed by authenticated Agent policy; the legacy endpoint never executes a sensor mutation.",
  },
} as const;

export type ApiLifecycleEntry = (typeof apiLifecycle)[keyof typeof apiLifecycle];

export function apiDeprecationHeaders(entry: ApiLifecycleEntry) {
  return {
    Deprecation: "true",
    Sunset: entry.sunset,
    Link: `<${entry.successor}>; rel="successor-version"`,
  } as const;
}
