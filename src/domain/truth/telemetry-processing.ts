export const TELEMETRY_PROCESSING_LEASE_MS = 5 * 60_000;
export const TELEMETRY_PROCESSING_HEARTBEAT_MS = 60_000;

export function normalizeTelemetryLeaseMs(leaseMs: number) {
  if (!Number.isFinite(leaseMs) || leaseMs <= 0) throw new Error("Telemetry lease duration must be a positive finite number.");
  return Math.floor(leaseMs);
}

export function telemetryLeaseDeadlineIso(leaseMs: number, nowMs = Date.now()) {
  return new Date(nowMs + normalizeTelemetryLeaseMs(leaseMs)).toISOString();
}

export type RecoverableTelemetryProcessingInput<TDetection, TRisk, TIncident> = {
  claimProcessing: () => Promise<boolean>;
  renewProcessing?: () => Promise<boolean>;
  heartbeatIntervalMs?: number;
  evaluateDetections: () => TDetection[];
  persistDetection: (detection: TDetection) => Promise<unknown>;
  calculateRisk: (detections: TDetection[]) => TRisk;
  persistRisk: (risk: TRisk) => Promise<unknown>;
  createIncident: (detections: TDetection[], risk: TRisk) => Promise<TIncident>;
  auditSuccess: (detections: TDetection[], risk: TRisk, incident: TIncident) => Promise<unknown>;
  markProcessed: () => Promise<boolean>;
  markRetryableFailure: (cause: unknown) => Promise<boolean>;
};

export function telemetryRecoveryDelayMs(state: string, attemptCount: number) {
  if (state === "processing") return 5 * 60_000;
  if (state !== "retryable_failure") return 0;
  const exponent = Math.min(6, Math.max(0, attemptCount - 1));
  return Math.min(15 * 60_000, 15_000 * 2 ** exponent);
}

export function telemetryProcessingIsTerminal(state: string | undefined) {
  return state === "processed" || state === "permanent_rejection";
}

export function telemetryNeedsProcessing(state: string | undefined) {
  return !telemetryProcessingIsTerminal(state);
}

export function telemetryProcessingClaimEligible(input: {
  state: string; processingLeaseUntil?: string; nowMs?: number;
}) {
  if (["pending", "retryable_failure", "legacy_unknown"].includes(input.state)) return true;
  if (input.state !== "processing") return false;
  if (!input.processingLeaseUntil) return true;
  const leaseMs = new Date(input.processingLeaseUntil).getTime();
  return Number.isFinite(leaseMs) && leaseMs <= (input.nowMs ?? Date.now());
}

export function telemetryProcessingTokenOwnsAttempt(
  state: string, currentToken: string | undefined, expectedToken: string,
) {
  return state === "processing" && Boolean(currentToken) && currentToken === expectedToken;
}

export async function runRecoverableTelemetryProcessing<TDetection, TRisk, TIncident>(
  input: RecoverableTelemetryProcessingInput<TDetection, TRisk, TIncident>,
) {
  const owned = await input.claimProcessing();
  if (!owned) return { owned: false as const };

  let ownershipLost = false;
  let stopped = false;
  let renewalTail: Promise<boolean> = Promise.resolve(true);
  const renew = () => {
    if (!input.renewProcessing || stopped || ownershipLost) return Promise.resolve(!ownershipLost);
    const next = renewalTail.then(async () => {
      if (stopped || ownershipLost) return !ownershipLost;
      try {
        const renewed = await input.renewProcessing!();
        if (!renewed) ownershipLost = true;
        return renewed;
      } catch {
        ownershipLost = true;
        return false;
      }
    });
    renewalTail = next.catch(() => false);
    return next;
  };
  const requireOwnership = async () => {
    if (ownershipLost || !await renew()) throw new Error("Telemetry processing ownership was lost during execution.");
  };

  const heartbeatMs = Math.max(10, input.heartbeatIntervalMs ?? TELEMETRY_PROCESSING_HEARTBEAT_MS);
  const heartbeat = input.renewProcessing ? setInterval(() => { void renew(); }, heartbeatMs) : undefined;
  heartbeat?.unref?.();

  try {
    await requireOwnership();
    const detections = input.evaluateDetections();
    for (const detection of detections) {
      await requireOwnership();
      await input.persistDetection(detection);
    }
    await requireOwnership();
    const risk = input.calculateRisk(detections);
    await requireOwnership();
    await input.persistRisk(risk);
    await requireOwnership();
    const incident = await input.createIncident(detections, risk);
    await requireOwnership();
    await input.auditSuccess(detections, risk, incident);
    await requireOwnership();
    if (!await input.markProcessed()) throw new Error("Telemetry processing ownership was lost before completion.");
    return { owned: true as const, detections, risk, incident };
  } catch (cause) {
    try {
      await input.markRetryableFailure(cause);
    } catch {
      // A failed ledger update must not mask the original processing failure. The canonical
      // ownership/token rules prevent a stale processor from regressing a newer/terminal truth.
    }
    throw cause;
  } finally {
    stopped = true;
    if (heartbeat) clearInterval(heartbeat);
    await renewalTail.catch(() => false);
  }
}
