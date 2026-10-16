import "server-only";

import type { AuthSessionRecord } from "@/types/insider-risk";
import type { StepUpPurpose } from "@/types/auth";

const defaults: Record<StepUpPurpose, number> = {
  remote_control: 15 * 60,
  remote_elevation: 5 * 60,
  remote_it_action: 15 * 60,
};

function boundedSeconds(name: string, fallback: number) {
  const parsed = Number(process.env[name] ?? fallback);
  return Number.isInteger(parsed) ? Math.min(3600, Math.max(60, parsed)) : fallback;
}

export function stepUpMaxAgeSeconds(purpose: StepUpPurpose) {
  if (purpose === "remote_control") return boundedSeconds("REMOTE_CONTROL_STEP_UP_MAX_AGE_SECONDS", defaults[purpose]);
  if (purpose === "remote_elevation") return boundedSeconds("REMOTE_ELEVATION_STEP_UP_MAX_AGE_SECONDS", defaults[purpose]);
  return boundedSeconds("REMOTE_IT_ACTION_STEP_UP_MAX_AGE_SECONDS", defaults[purpose]);
}

export function evaluateStepUp(session: AuthSessionRecord, purpose: StepUpPurpose, nowMs = Date.now()) {
  const maxAgeSeconds = stepUpMaxAgeSeconds(purpose);
  const authenticatedAtMs = Date.parse(session.authenticatedAt);
  const ageSeconds = Number.isFinite(authenticatedAtMs) ? Math.max(0, Math.floor((nowMs - authenticatedAtMs) / 1000)) : Number.POSITIVE_INFINITY;
  const ok = session.authenticationMethod === "oidc"
    && session.mfaAuthenticated === true
    && session.authTimeVerified === true
    && ageSeconds <= maxAgeSeconds;
  return { ok, ageSeconds, maxAgeSeconds, method: session.authenticationMethod, mfa: session.mfaAuthenticated, authTimeVerified: session.authTimeVerified };
}

export function stepUpDetails(session: AuthSessionRecord, purpose: StepUpPurpose, returnTo = "/support") {
  const result = evaluateStepUp(session, purpose);
  const params = new URLSearchParams({ rememberMe: "false", returnTo, stepUp: purpose });
  return {
    ...result,
    purpose,
    reauthenticateUrl: `/api/auth/oidc/start?${params.toString()}`,
  };
}
