import "server-only";

import { createHash, randomBytes } from "node:crypto";

import { cookies } from "next/headers";
import { cache } from "react";

import { getInsiderRiskRepository } from "@/repositories/insider-risk.repository.factory";
import { findTargetSessionBinding } from "@/repositories/iam-authorization.repository";
import { findIamUserById, iamUserToSessionUser } from "@/services/iam/directory.service";
import { iamAuthorizationMode } from "@/services/iam/authorization.service";
import type { AuthenticationAssurance } from "@/types/auth";
import type { AuthSessionRecord } from "@/types/insider-risk";
import type { SessionUser } from "@/types/user";

export const SESSION_COOKIE_NAME = "insideer_eye_session";

export function shouldUseSecureSessionCookie() {
  const explicit = process.env.SESSION_COOKIE_SECURE?.trim().toLowerCase();
  if (explicit === "true") return true;
  if (explicit === "false") return false;
  try {
    return new URL(process.env.APP_ORIGIN ?? "http://127.0.0.1:3000").protocol === "https:";
  } catch {
    return process.env.NODE_ENV === "production";
  }
}

const SESSION_DURATION_SECONDS = 60 * 60 * 8;
const REMEMBERED_SESSION_DURATION_SECONDS = 60 * 60 * 24 * 14;

function boundedInt(value: string | undefined, fallback: number, minimum: number, maximum: number) {
  const parsed = Number(value ?? fallback);
  return Number.isInteger(parsed) ? Math.min(maximum, Math.max(minimum, parsed)) : fallback;
}

function normalIdleTimeoutSeconds(rememberMe: boolean) {
  const minutes = rememberMe
    ? boundedInt(process.env.SESSION_REMEMBERED_IDLE_TIMEOUT_MINUTES, 480, 5, 20_160)
    : boundedInt(process.env.SESSION_IDLE_TIMEOUT_MINUTES, 30, 5, 1_440);
  return minutes * 60;
}

function sessionTouchIntervalSeconds() {
  return boundedInt(process.env.SESSION_TOUCH_INTERVAL_SECONDS, 300, 30, 900);
}

function tokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function canonicalIamRequired() {
  return (
    process.env.PERSISTENCE_MODE === "postgres" || Boolean(process.env.DATABASE_RUNTIME_URL || process.env.DATABASE_URL)
  );
}

export async function createSessionToken(
  user: SessionUser,
  rememberMe: boolean,
  rotationReason = "login",
  maxDurationSeconds?: number,
  authzVersion?: number,
  assurance?: AuthenticationAssurance,
) {
  if (canonicalIamRequired() && (!Number.isInteger(authzVersion) || Number(authzVersion) < 1)) {
    throw new Error("A canonical IAM authorization revision is required to create a session.");
  }
  const effectiveAuthzVersion = authzVersion ?? 1;
  const normalDuration = rememberMe ? REMEMBERED_SESSION_DURATION_SECONDS : SESSION_DURATION_SECONDS;
  const duration = maxDurationSeconds ? Math.min(normalDuration, Math.max(60, maxDurationSeconds)) : normalDuration;
  const configuredIdle =
    rotationReason === "break_glass_login" ? Math.min(10 * 60, duration) : normalIdleTimeoutSeconds(rememberMe);
  const idleTimeoutSeconds = Math.min(duration, Math.max(60, configuredIdle));
  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + duration * 1000).toISOString();
  const idleExpiresAt = new Date(
    Math.min(new Date(expiresAt).getTime(), now.getTime() + idleTimeoutSeconds * 1000),
  ).toISOString();
  const authentication = assurance ?? {
    method: rotationReason === "break_glass_login" ? ("break_glass" as const) : ("local" as const),
    authenticatedAt: now.toISOString(),
    amr: ["pwd"],
    mfa: false,
    authTimeVerified: false,
  };
  let targetBinding: {
    principal_id: string;
    membership_id: string;
    authority_revision: number;
  } | null = null;
  if (canonicalIamRequired() && iamAuthorizationMode() !== "LEGACY") {
    try {
      targetBinding = await findTargetSessionBinding(user, user.id);
    } catch {
      targetBinding = null;
    }
  }
  const session: AuthSessionRecord = {
    ...user,
    id: `ses_${crypto.randomUUID()}`,
    tokenHash: tokenHash(token),
    user,
    createdAt: now.toISOString(),
    expiresAt,
    idleExpiresAt,
    idleTimeoutSeconds,
    lastSeenAt: now.toISOString(),
    authzVersion: effectiveAuthzVersion,
    ...(targetBinding
      ? {
          targetPrincipalId: targetBinding.principal_id,
          targetMembershipId: targetBinding.membership_id,
          targetAuthorityRevision: Number(targetBinding.authority_revision),
        }
      : {}),
    authenticationMethod: authentication.method,
    authenticatedAt: authentication.authenticatedAt,
    authenticationAmr: authentication.amr,
    ...(authentication.acr ? { authenticationAcr: authentication.acr } : {}),
    mfaAuthenticated: authentication.mfa,
    authTimeVerified: authentication.authTimeVerified,
    ...(authentication.stepUpPurpose ? { stepUpPurpose: authentication.stepUpPurpose } : {}),
    rotationReason,
  };
  await getInsiderRiskRepository().createSession(session);
  return {
    token,
    maxAge: rememberMe ? duration : undefined,
    expiresAt,
    idleExpiresAt,
  };
}

async function failClosedSession(tokenDigest: string, reason: string) {
  await getInsiderRiskRepository().revokeSession(
    tokenDigest,
    new Date().toISOString(),
    "system:session_freshness",
    reason,
  );
}

export async function verifySessionTokenWithContext(
  token: string,
): Promise<{ user: SessionUser; session: AuthSessionRecord } | null> {
  const digest = tokenHash(token);
  const repository = getInsiderRiskRepository();
  const session = await repository.getSessionByTokenHash(digest);
  if (!session || session.revokedAt) return null;

  const nowMs = Date.now();
  if (new Date(session.expiresAt).getTime() <= nowMs) {
    await failClosedSession(digest, "absolute_session_expired");
    return null;
  }
  if (!session.idleExpiresAt || !session.idleTimeoutSeconds || !session.authzVersion) {
    await failClosedSession(digest, "session_freshness_metadata_missing");
    return null;
  }
  if (new Date(session.idleExpiresAt).getTime() <= nowMs) {
    await failClosedSession(digest, "idle_session_expired");
    return null;
  }

  let currentUser = session.user;
  let currentAuthzVersion = session.authzVersion;
  if (canonicalIamRequired()) {
    let identity;
    try {
      identity = await findIamUserById(session, session.user.id);
    } catch {
      await failClosedSession(digest, "iam_freshness_check_failed");
      return null;
    }
    if (!identity || !identity.active) {
      await failClosedSession(digest, "iam_identity_inactive_or_missing");
      return null;
    }
    if (identity.authzVersion !== session.authzVersion) {
      await failClosedSession(digest, "iam_authorization_version_changed");
      return null;
    }
    currentUser = iamUserToSessionUser(identity);
    currentAuthzVersion = identity.authzVersion;
  }

  const lastSeenMs = new Date(session.lastSeenAt).getTime();
  const shouldTouch = !Number.isFinite(lastSeenMs) || nowMs - lastSeenMs >= sessionTouchIntervalSeconds() * 1000;
  if (shouldTouch) {
    const absoluteMs = new Date(session.expiresAt).getTime();
    const nextLastSeenAt = new Date(nowMs).toISOString();
    const nextIdleExpiresAt = new Date(Math.min(absoluteMs, nowMs + session.idleTimeoutSeconds * 1000)).toISOString();
    await repository.touchSession(digest, {
      lastSeenAt: nextLastSeenAt,
      idleExpiresAt: nextIdleExpiresAt,
      user: currentUser,
      authzVersion: currentAuthzVersion,
    });
  }

  return { user: currentUser, session: { ...session, user: currentUser, authzVersion: currentAuthzVersion } };
}

export async function verifySessionToken(token: string): Promise<SessionUser | null> {
  return (await verifySessionTokenWithContext(token))?.user ?? null;
}

export async function revokeSessionToken(token: string) {
  await getInsiderRiskRepository().revokeSession(
    tokenHash(token),
    new Date().toISOString(),
    "user:self",
    "user_logout",
  );
}

export async function getCurrentSessionToken() {
  const cookieStore = await cookies();
  return cookieStore.get(SESSION_COOKIE_NAME)?.value ?? null;
}

export const getCurrentAuthSession = cache(async function getCurrentAuthSession() {
  const token = await getCurrentSessionToken();
  return token ? verifySessionTokenWithContext(token) : null;
});

export const getCurrentUser = cache(async function getCurrentUser() {
  return (await getCurrentAuthSession())?.user ?? null;
});
