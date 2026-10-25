import "server-only";

import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from "node:crypto";

import { oidcAssuranceFromClaims } from "@/lib/auth/oidc-assurance";
import { oidcEmailAllowed, oidcTokenRequestHeaders } from "@/lib/auth/oidc-flow-helpers";
import {
  getOidcDiscovery,
  oidcConfigured,
  oidcConnectionPrefix,
  oidcLabel,
  oidcSetting,
  oidcSigningAlgorithms,
  requiredOidcSetting,
} from "@/lib/auth/oidc-provider";
import { oidcTokenVerifier } from "@/lib/auth/oidc-token-verifier";
import { hasLocalBreakGlassAccount } from "@/lib/auth/provider";
import { findTenantAuthContextByScope, type TenantAuthContext } from "@/lib/auth/tenant-context";
import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withOidcStateRls, withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import {
  findIamUserById,
  findIamUserByOidc,
  findIamUserByTargetOidc,
  iamUserToSessionUser,
  upsertIamUser,
} from "@/services/iam/directory.service";
import type { AuthenticationAssurance, StepUpPurpose } from "@/types/auth";
import type { EntityScope } from "@/types/tenancy";
import type { SessionUser } from "@/types/user";

type OidcTransactionRow = Record<string, unknown> & {
  id: string;
  tenant_id: string;
  organization_id: string;
  environment_id: string;
  nonce_hash: string;
  code_verifier_ciphertext: string;
  remember_me: boolean;
  return_to: string;
  step_up_purpose: StepUpPurpose | null;
  step_up_user_id: string | null;
};

export function oidcEnabled(context: TenantAuthContext) {
  return oidcConfigured(context);
}

export function localBreakGlassEnabled(context: TenantAuthContext) {
  return hasLocalBreakGlassAccount(context);
}

export function oidcProviderLabel(context: TenantAuthContext) {
  return oidcLabel(context);
}

function redirectUri(context: TenantAuthContext) {
  const explicit = oidcSetting(context, "REDIRECT_URI");
  if (explicit) return explicit;
  const origin =
    context.publicOrigin || (context.oidcConnectionKey === "default" ? process.env.APP_ORIGIN?.trim() : undefined);
  if (!origin)
    throw new Error(`Tenant ${context.key} requires publicOrigin or ${oidcConnectionPrefix(context)}REDIRECT_URI.`);
  return `${origin.replace(/\/$/u, "")}/api/auth/oidc/callback`;
}

function safeReturnTo(value: string | null) {
  return value?.startsWith("/") && !value.startsWith("//") ? value : "/";
}

function b64url(input: Buffer | string) {
  return Buffer.from(input).toString("base64url");
}

function sha256(value: string) {
  return createHash("sha256").update(value).digest();
}

function hashText(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function authKey() {
  const secret = process.env.AUTH_SECRET?.trim();
  if (!secret) throw new Error("AUTH_SECRET is required.");
  return sha256(secret);
}

function encrypt(value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", authKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return `${b64url(iv)}.${b64url(ciphertext)}.${b64url(cipher.getAuthTag())}`;
}

function decrypt(value: string) {
  const [iv, ciphertext, tag] = value.split(".");
  if (!iv || !ciphertext || !tag) throw new Error("OIDC transaction verifier is malformed.");
  const decipher = createDecipheriv("aes-256-gcm", authKey(), Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, "base64url")), decipher.final()]).toString("utf8");
}

export async function beginOidcLogin(
  context: TenantAuthContext,
  input: { rememberMe: boolean; returnTo?: string; stepUpPurpose?: StepUpPurpose; stepUpUserId?: string },
) {
  if (input.stepUpPurpose && !input.stepUpUserId)
    throw new Error("Step-up authentication requires an existing interactive user session.");
  if (!oidcEnabled(context)) throw new Error(`Enterprise SSO is not configured for tenant ${context.key}.`);
  const meta = await getOidcDiscovery(context);
  const state = b64url(randomBytes(32));
  const nonce = b64url(randomBytes(32));
  const verifier = b64url(randomBytes(48));
  const challenge = b64url(sha256(verifier));
  const sql = getPostgresClient();

  await withRlsScope(sql, context, async (tx) => {
    await tx`
      insert into oidc_auth_transactions (
        id, tenant_id, organization_id, environment_id,
        state_hash, nonce_hash, code_verifier_ciphertext,
        remember_me, return_to, step_up_purpose, step_up_user_id, expires_at
      ) values (
        ${`oidctx_${randomUUID().replaceAll("-", "")}`},
        ${context.tenantId}, ${context.organizationId}, ${context.environmentId},
        ${hashText(state)}, ${hashText(nonce)}, ${encrypt(verifier)},
        ${input.rememberMe}, ${safeReturnTo(input.returnTo ?? null)}, ${input.stepUpPurpose ?? null}, ${input.stepUpUserId ?? null},
        now() + interval '10 minutes'
      )
    `;
  });

  const url = new URL(meta.authorization_endpoint);
  url.searchParams.set("client_id", requiredOidcSetting(context, "CLIENT_ID"));
  url.searchParams.set("response_type", "code");
  url.searchParams.set("redirect_uri", redirectUri(context));
  url.searchParams.set("scope", oidcSetting(context, "SCOPES") || "openid profile email groups");
  url.searchParams.set("state", state);
  url.searchParams.set("nonce", nonce);
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");
  if (input.stepUpPurpose) {
    url.searchParams.set("prompt", "login");
    url.searchParams.set("max_age", "0");
    const requestedAcr = oidcSetting(context, "STEP_UP_ACR_VALUES");
    if (requestedAcr) url.searchParams.set("acr_values", requestedAcr);
  }
  return { url: url.toString(), state };
}

function scopeFromTransaction(row: OidcTransactionRow): EntityScope {
  return {
    tenantId: String(row.tenant_id),
    organizationId: String(row.organization_id),
    environmentId: String(row.environment_id),
  };
}

async function resolveOidcTransaction(stateHash: string) {
  const sql = getPostgresClient();
  return withOidcStateRls(sql, stateHash, async (tx) => {
    const rows = await tx<OidcTransactionRow[]>`
      select id,tenant_id,organization_id,environment_id,nonce_hash,code_verifier_ciphertext,
             remember_me,return_to,step_up_purpose,step_up_user_id
      from oidc_auth_transactions
      where state_hash=${stateHash}
        and consumed_at is null
        and expires_at > now()
      limit 1
    `;
    return rows[0] ?? null;
  });
}

export async function completeOidcLogin(input: { state: string; code: string }): Promise<{
  user: SessionUser;
  authzVersion: number;
  rememberMe: boolean;
  returnTo: string;
  publicOrigin?: string;
  assurance: AuthenticationAssurance;
}> {
  const stateHash = hashText(input.state);
  const bootstrap = await resolveOidcTransaction(stateHash);
  if (!bootstrap) throw new Error("OIDC transaction is invalid or expired.");
  const scope = scopeFromTransaction(bootstrap);
  const context = findTenantAuthContextByScope(scope);
  if (!context) throw new Error("OIDC transaction tenant is no longer configured.");
  if (!oidcEnabled(context)) throw new Error("OIDC provider is unavailable for this tenant.");
  const sql = getPostgresClient();

  return withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<OidcTransactionRow[]>`
      select id,tenant_id,organization_id,environment_id,nonce_hash,code_verifier_ciphertext,
             remember_me,return_to,step_up_purpose,step_up_user_id
      from oidc_auth_transactions
      where id=${bootstrap.id}
        and state_hash=${stateHash}
        and consumed_at is null
        and expires_at > now()
      limit 1
      for update
    `;
    const row = rows[0];
    if (!row) throw new Error("OIDC transaction was already consumed or expired.");

    const meta = await getOidcDiscovery(context);
    const body = new URLSearchParams({
      grant_type: "authorization_code",
      code: input.code,
      redirect_uri: redirectUri(context),
      client_id: requiredOidcSetting(context, "CLIENT_ID"),
      code_verifier: decrypt(String(row.code_verifier_ciphertext)),
    });
    const response = await fetch(meta.token_endpoint, {
      method: "POST",
      headers: oidcTokenRequestHeaders(context, body),
      body,
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
    if (!response.ok) throw new Error(`OIDC token exchange failed (${response.status}).`);

    const tokens = (await response.json()) as { id_token?: string };
    if (!tokens.id_token) throw new Error("OIDC token response did not include an ID token.");
    const claims = await oidcTokenVerifier.verify({
      token: tokens.id_token,
      expectedNonceHash: String(row.nonce_hash),
      jwksUri: meta.jwks_uri,
      expected: {
        issuer: meta.issuer,
        clientId: requiredOidcSetting(context, "CLIENT_ID"),
        allowedAlgorithms: oidcSigningAlgorithms(context),
      },
    });
    const assurance = oidcAssuranceFromClaims(claims, {
      allowedAmr: oidcSetting(context, "MFA_AMR_VALUES") || "mfa",
      allowedAcr: oidcSetting(context, "MFA_ACR_VALUES") || "",
      purpose: row.step_up_purpose ?? undefined,
    });

    const email = String(claims.email ?? "")
      .trim()
      .toLowerCase();
    if (!email || !oidcEmailAllowed(context, email))
      throw new Error("OIDC identity email is not allowed for this tenant.");
    const requireVerified = oidcSetting(context, "REQUIRE_EMAIL_VERIFIED") ?? "true";
    if (requireVerified !== "false" && claims.email_verified !== true) throw new Error("OIDC email must be verified.");

    const oidcIdentity = await findIamUserByOidc(scope, claims.iss, claims.sub);
    const targetIdentity = await findIamUserByTargetOidc(scope, claims.iss, claims.sub);
    if (!oidcIdentity || !targetIdentity || oidcIdentity.id !== targetIdentity.id) {
      throw new Error("OIDC subject is not explicitly linked to an active target identity.");
    }
    if (row.step_up_user_id) {
      const expectedIdentity = await findIamUserById(scope, row.step_up_user_id);
      if (
        !expectedIdentity ||
        expectedIdentity.source !== "oidc" ||
        expectedIdentity.oidcIssuer !== claims.iss ||
        expectedIdentity.oidcSubject !== claims.sub ||
        oidcIdentity.id !== expectedIdentity.id ||
        targetIdentity.id !== expectedIdentity.id
      ) {
        throw new Error("Step-up authentication must verify the same provider, issuer, and subject.");
      }
    }
    const existing = oidcIdentity;
    if (!existing.active) throw new Error("OIDC account is disabled by directory policy.");

    const user = await upsertIamUser({
      ...scope,
      id: existing?.id,
      userName: String(claims.preferred_username || existing?.userName || email),
      email,
      displayName: String(claims.name || existing?.displayName || email),
      active: existing?.active ?? true,
      role: existing.role,
      department: String(claims.department || existing?.department || "Unassigned"),
      source: existing.source,
      oidcIssuer: claims.iss,
      oidcSubject: claims.sub,
      locale: claims.locale ? String(claims.locale) : existing?.locale,
      timeZone: claims.zoneinfo ? String(claims.zoneinfo) : existing?.timeZone,
      markLogin: true,
    });

    if (row.step_up_user_id && user.id !== row.step_up_user_id) {
      throw new Error("Step-up authentication must verify the same signed-in identity.");
    }

    await tx`update oidc_auth_transactions set consumed_at=now() where id=${String(row.id)}`;
    return {
      user: iamUserToSessionUser(user),
      authzVersion: user.authzVersion,
      rememberMe: Boolean(row.remember_me),
      returnTo: safeReturnTo(String(row.return_to)),
      publicOrigin: context.publicOrigin,
      assurance,
    };
  });
}
