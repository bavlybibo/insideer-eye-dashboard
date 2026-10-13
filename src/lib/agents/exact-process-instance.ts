export const exactProcessInstanceResponseCapability = "process_tree_response" as const;

export const exactProcessInstanceResponseCapabilities = [
  "safe_commands",
  "typed_containment_commands",
  "response_center",
  exactProcessInstanceResponseCapability,
  "realtime_command_wait_v1",
] as const;

export type ExactProcessInstanceTarget = {
  pid: number;
  startedAtEpochSeconds: number;
};

type ObservedProcess = {
  pid?: number;
  startedAtEpochSeconds?: number;
};

function isPositiveInteger(value: unknown, minimum: number) {
  return Number.isInteger(value) && Number(value) >= minimum;
}

export function isExactProcessInstanceTarget(value: unknown): value is ExactProcessInstanceTarget {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record);
  return keys.length === 2
    && keys.every((key) => key === "pid" || key === "startedAtEpochSeconds")
    && isPositiveInteger(record.pid, 5)
    && isPositiveInteger(record.startedAtEpochSeconds, 1);
}

export function exactProcessInstanceTargetFromObservation(
  processes: readonly ObservedProcess[],
  pid: number,
): ExactProcessInstanceTarget | undefined {
  if (!isPositiveInteger(pid, 5)) return undefined;
  const observed = processes.find((process) => process.pid === pid);
  if (!observed || !isPositiveInteger(observed.startedAtEpochSeconds, 1)) return undefined;
  return { pid, startedAtEpochSeconds: Number(observed.startedAtEpochSeconds) };
}

export function exactProcessInstanceResultMatchesTarget(
  requested: unknown,
  details: Record<string, unknown>,
) {
  return isExactProcessInstanceTarget(requested)
    && details.pid === requested.pid
    && details.startedAtEpochSeconds === requested.startedAtEpochSeconds
    && typeof details.processName === "string"
    && details.processName.trim().length > 0
    && details.providerVerifiedExited === true;
}

export function exactProcessInstanceTargetSummary(value: unknown) {
  return isExactProcessInstanceTarget(value)
    ? `PID ${value.pid} / start ${value.startedAtEpochSeconds}`
    : "Exact target unavailable (legacy or incompatible command)";
}

export function exactProcessInstanceCompatibility(capabilities: readonly string[]) {
  const missingCapabilities = exactProcessInstanceResponseCapabilities.filter(
    (capability) => !capabilities.includes(capability),
  );
  return {
    compatible: missingCapabilities.length === 0,
    missingCapabilities,
    reason: missingCapabilities.length === 0
      ? undefined
      : "Exact-instance response unavailable because this Agent does not advertise the required response contract.",
  };
}
