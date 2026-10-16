import "server-only";

import { createHash } from "node:crypto";

import { trustedProxyHeaders } from "@/lib/security/trusted-proxy";
import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";

type AttemptState = {
  failures: number;
  firstFailureAt: number;
  lockedUntil?: number;
};

type DatabaseAttemptState = {
  failures: number;
  first_failure_at: Date;
  locked_until: Date | null;
};

type ThrottleKey = {
  keyHash: string;
  maximum: number;
  windowMs: number;
  lockMs: number;
  clearOnSuccess?: boolean;
};

const attempts = new Map<string, AttemptState>();
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_LOCK_MS = 15 * 60 * 1000;
const REGISTRATION_WINDOW_MS = 30 * 60 * 1000;
const REGISTRATION_LOCK_MS = 30 * 60 * 1000;

function digest(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function normalizedEmail(email: string) {
  return email.trim().toLowerCase();
}

function usefulIp(ip: string) {
  const value = ip.trim();
  return value && value !== "unknown" && value !== "direct-client" ? value : undefined;
}

function loginKeysFor(email: string, ip: string, scopeKey = "global"): ThrottleKey[] {
  const identity = normalizedEmail(email);
  const clientIp = usefulIp(ip);
  return [
    { keyHash: digest(`login:${scopeKey}:identity:${identity}`), maximum: 5, windowMs: LOGIN_WINDOW_MS, lockMs: LOGIN_LOCK_MS, clearOnSuccess: true },
    ...(clientIp ? [
      { keyHash: digest(`login:${scopeKey}:identity-ip:${identity}|${clientIp}`), maximum: 5, windowMs: LOGIN_WINDOW_MS, lockMs: LOGIN_LOCK_MS, clearOnSuccess: true },
      { keyHash: digest(`login:${scopeKey}:ip:${clientIp}`), maximum: 30, windowMs: LOGIN_WINDOW_MS, lockMs: LOGIN_LOCK_MS },
    ] : []),
  ];
}

function registrationKeysFor(email: string, ip: string, scopeKey = "global"): ThrottleKey[] {
  const identity = normalizedEmail(email);
  const clientIp = usefulIp(ip);
  return [
    { keyHash: digest(`register:${scopeKey}:identity:${identity}`), maximum: 3, windowMs: REGISTRATION_WINDOW_MS, lockMs: REGISTRATION_LOCK_MS },
    ...(clientIp ? [
      { keyHash: digest(`register:${scopeKey}:identity-ip:${identity}|${clientIp}`), maximum: 3, windowMs: REGISTRATION_WINDOW_MS, lockMs: REGISTRATION_LOCK_MS },
      { keyHash: digest(`register:${scopeKey}:ip:${clientIp}`), maximum: 12, windowMs: REGISTRATION_WINDOW_MS, lockMs: REGISTRATION_LOCK_MS },
    ] : []),
  ];
}

function usesPostgres() {
  return process.env.PERSISTENCE_MODE === "postgres" || Boolean((process.env.DATABASE_RUNTIME_URL || process.env.DATABASE_URL) && process.env.NODE_ENV === "production");
}

function evaluateState(state: AttemptState | undefined, policy: ThrottleKey, now = Date.now()) {
  if (!state) return { allowed: true as const };
  if (state.lockedUntil && state.lockedUntil > now) {
    return {
      allowed: false as const,
      retryAfterSeconds: Math.ceil((state.lockedUntil - now) / 1000),
    };
  }
  if (now - state.firstFailureAt > policy.windowMs) return { allowed: true as const };
  return { allowed: true as const };
}

async function databaseState(keyHash: string): Promise<AttemptState | undefined> {
  const sql = getPostgresClient();
  const rows = await sql<DatabaseAttemptState[]>`
    select failures, first_failure_at, locked_until
    from login_rate_limits
    where key_hash = ${keyHash}
    limit 1
  `;
  const row = rows[0];
  if (!row) return undefined;
  return {
    failures: row.failures,
    firstFailureAt: row.first_failure_at.getTime(),
    lockedUntil: row.locked_until?.getTime(),
  };
}

async function recordDatabaseAttempt(policy: ThrottleKey) {
  const sql = getPostgresClient();
  await sql`
    insert into login_rate_limits (
      key_hash, failures, first_failure_at, locked_until, updated_at
    ) values (
      ${policy.keyHash}, 1, now(), null, now()
    )
    on conflict (key_hash) do update set
      failures = case
        when login_rate_limits.first_failure_at < now() - (${policy.windowMs} * interval '1 millisecond') then 1
        else login_rate_limits.failures + 1
      end,
      first_failure_at = case
        when login_rate_limits.first_failure_at < now() - (${policy.windowMs} * interval '1 millisecond') then now()
        else login_rate_limits.first_failure_at
      end,
      locked_until = case
        when (
          case
            when login_rate_limits.first_failure_at < now() - (${policy.windowMs} * interval '1 millisecond') then 1
            else login_rate_limits.failures + 1
          end
        ) >= ${policy.maximum}
        then now() + (${policy.lockMs} * interval '1 millisecond')
        else null
      end,
      updated_at = now()
  `;
}

function recordMemoryAttempt(policy: ThrottleKey, now = Date.now()) {
  const current = attempts.get(policy.keyHash);
  const state = current && now - current.firstFailureAt <= policy.windowMs
    ? { ...current, failures: current.failures + 1 }
    : { failures: 1, firstFailureAt: now };
  if (state.failures >= policy.maximum) state.lockedUntil = now + policy.lockMs;
  attempts.set(policy.keyHash, state);
}

async function checkPolicies(policies: ThrottleKey[]) {
  const now = Date.now();
  let longestRetry = 0;
  for (const policy of policies) {
    const state = usesPostgres() ? await databaseState(policy.keyHash) : attempts.get(policy.keyHash);
    const result = evaluateState(state, policy, now);
    if (!result.allowed) longestRetry = Math.max(longestRetry, result.retryAfterSeconds);
    if (!usesPostgres() && state && now - state.firstFailureAt > policy.windowMs) attempts.delete(policy.keyHash);
  }
  return longestRetry > 0
    ? { allowed: false as const, retryAfterSeconds: longestRetry }
    : { allowed: true as const };
}

async function recordPolicies(policies: ThrottleKey[]) {
  const now = Date.now();
  for (const policy of policies) {
    if (usesPostgres()) await recordDatabaseAttempt(policy);
    else recordMemoryAttempt(policy, now);
  }
}

export async function checkLoginRateLimit(email: string, ip: string, scopeKey = "global") {
  return checkPolicies(loginKeysFor(email, ip, scopeKey));
}

export async function recordLoginFailure(email: string, ip: string, scopeKey = "global") {
  await recordPolicies(loginKeysFor(email, ip, scopeKey));
}

export async function clearLoginFailures(email: string, ip: string, scopeKey = "global") {
  const keys = loginKeysFor(email, ip, scopeKey).filter((key) => key.clearOnSuccess).map((key) => key.keyHash);
  if (!keys.length) return;
  if (usesPostgres()) {
    const sql = getPostgresClient();
    await sql`delete from login_rate_limits where key_hash in ${sql(keys)}`;
    return;
  }
  keys.forEach((key) => attempts.delete(key));
}

export async function checkRegistrationRateLimit(email: string, ip: string, scopeKey = "global") {
  return checkPolicies(registrationKeysFor(email, ip, scopeKey));
}

export async function recordRegistrationAttempt(email: string, ip: string, scopeKey = "global") {
  await recordPolicies(registrationKeysFor(email, ip, scopeKey));
}

export function getRequestIp(request: Request) {
  if (trustedProxyHeaders(request.headers)) {
    return (
      request.headers.get("cf-connecting-ip") ||
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      request.headers.get("x-real-ip") ||
      "unknown"
    );
  }
  return "direct-client";
}

export function resetLoginRateLimitForTests() {
  attempts.clear();
}
