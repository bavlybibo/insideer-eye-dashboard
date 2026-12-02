import "server-only";

import { z } from "zod";

export const DEFAULT_TESTED_AGENT_VERSION = "0.20.0-beta.5";
// Configuration baseline from the documented Linux source, not signed-release attestation.
export const DEFAULT_LINUX_AGENT_TARGET_VERSION = "0.38.0";

const configSchema = z.object({
  mode: z.literal("postgres").default("postgres"),
  authMode: z.enum(["mtls-proxy", "legacy-bearer"]).default("mtls-proxy"),
  heartbeatHealthySeconds: z.coerce.number().int().min(5).max(3600).default(45),
  heartbeatOfflineSeconds: z.coerce.number().int().min(10).max(86_400).default(120),
  heartbeatIntervalSeconds: z.coerce.number().int().min(5).max(3600).default(15),
  credentialTtlDays: z.coerce.number().int().min(1).max(365).default(30),
  enrollmentDefaultTtlMinutes: z.coerce.number().int().min(5).max(1440).default(30),
  eventBatchMaximum: z.coerce.number().int().min(1).max(100).default(100),
  eventBatchMaximumBytes: z.coerce.number().int().min(1024).max(10_000_000).default(1_000_000),
  commandPollIntervalSeconds: z.coerce.number().int().min(2).max(3600).default(10),
  commandDeliveryLeaseSeconds: z.coerce.number().int().min(15).max(86_400).default(60),
  policyVersion: z.string().min(1).max(60).default("1"),
  latestAgentVersion: z.string().min(1).max(60).default(DEFAULT_TESTED_AGENT_VERSION),
  latestLinuxAgentVersion: z.string().min(1).max(60).default(DEFAULT_LINUX_AGENT_TARGET_VERSION),
});

export function getAgentControlPlaneConfig() {
  return configSchema.parse({
    mode: process.env.AGENT_CONTROL_PLANE_MODE ?? "postgres",
    authMode: process.env.AGENT_AUTH_MODE ?? "mtls-proxy",
    heartbeatHealthySeconds: process.env.AGENT_HEARTBEAT_HEALTHY_SECONDS,
    heartbeatOfflineSeconds: process.env.AGENT_HEARTBEAT_OFFLINE_SECONDS,
    heartbeatIntervalSeconds: process.env.AGENT_HEARTBEAT_INTERVAL_SECONDS,
    credentialTtlDays: process.env.AGENT_CREDENTIAL_TTL_DAYS,
    enrollmentDefaultTtlMinutes: process.env.AGENT_ENROLLMENT_DEFAULT_TTL_MINUTES,
    eventBatchMaximum: process.env.AGENT_EVENT_BATCH_MAXIMUM,
    eventBatchMaximumBytes: process.env.AGENT_EVENT_BATCH_MAXIMUM_BYTES,
    commandPollIntervalSeconds: process.env.AGENT_COMMAND_POLL_INTERVAL_SECONDS,
    commandDeliveryLeaseSeconds: process.env.AGENT_COMMAND_DELIVERY_LEASE_SECONDS,
    policyVersion: process.env.AGENT_POLICY_VERSION,
    latestAgentVersion: process.env.AGENT_LATEST_VERSION,
    latestLinuxAgentVersion: process.env.AGENT_LATEST_LINUX_VERSION,
  });
}

/** Target metadata never authorizes a command or attests an artifact signature. */
export function getAgentTargetVersion(os: string | undefined) {
  const config = getAgentControlPlaneConfig();
  return os === "linux" ? config.latestLinuxAgentVersion : config.latestAgentVersion;
}
