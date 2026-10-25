export function networkSensorConfiguration(env: NodeJS.ProcessEnv = process.env) {
  return {
    // N1 has no production enablement path. A future approved isolated DB
    // qualification may explicitly register these handlers in that profile.
    enabled: env.INSIDEER_ENVIRONMENT === "qualification" && env.INSIDEER_NETWORK_SENSOR_QUALIFICATION_ENABLED === "true",
    maximumBodyBytes: 2 * 1024 * 1024,
    productionRegistered: false as const,
  };
}
