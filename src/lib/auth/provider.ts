import "server-only";

import { z } from "zod";

import { verifyPassword } from "@/lib/auth/password";
import type { TenantAuthContext } from "@/lib/auth/tenant-context";
import type { SessionUser } from "@/types/user";

const localAccountSchema = z.object({
  user: z.object({
    id: z.string().min(1),
    name: z.string().min(1),
    email: z.string().email(),
    role: z.enum(["super_admin", "it_admin", "soc_analyst", "it_operator", "employee"]),
    roleLabel: z.string().min(1),
    initials: z.string().min(1).max(4),
    department: z.string().min(1),
    tenantId: z.string().min(1),
    organizationId: z.string().min(1),
    environmentId: z.string().min(1),
    timeZone: z.string().optional(),
    locale: z.string().optional(),
  }),
  passwordHash: z.string().regex(/^scrypt(?:\$|:)[0-9a-f]+(?:\$|:)[0-9a-f]+$/iu),
  disabled: z.boolean().default(false),
});

type AuthResult =
  | { ok: true; user: SessionUser; provider: "local" }
  | { ok: false; reason: "invalid_credentials" | "provider_unavailable" | "account_disabled" };

function getLocalAccounts() {
  const configured = process.env.LOCAL_AUTH_ACCOUNTS_JSON;
  if (!configured) return [];
  const parsed = z.array(localAccountSchema).safeParse(JSON.parse(configured));
  if (!parsed.success) throw new Error("LOCAL_AUTH_ACCOUNTS_JSON failed validation.");
  return parsed.data;
}

function sameScope(user: SessionUser, context: TenantAuthContext) {
  return user.tenantId === context.tenantId
    && user.organizationId === context.organizationId
    && user.environmentId === context.environmentId;
}

export async function authenticateAccount(
  context: TenantAuthContext,
  email: string,
  password: string,
): Promise<AuthResult> {
  const normalizedEmail = email.trim().toLowerCase();

  if (process.env.LOCAL_AUTH_BREAK_GLASS_ENABLED !== "true") {
    return { ok: false, reason: "provider_unavailable" };
  }

  const local = getLocalAccounts().find(
    (account) => account.user.email.toLowerCase() === normalizedEmail && sameScope(account.user, context),
  );
  if (local) {
    if (local.disabled) return { ok: false, reason: "account_disabled" };
    if (!(await verifyPassword(password, local.passwordHash))) return { ok: false, reason: "invalid_credentials" };
    return { ok: true, user: local.user, provider: "local" };
  }

  if (!process.env.LOCAL_AUTH_ACCOUNTS_JSON) return { ok: false, reason: "provider_unavailable" };
  return { ok: false, reason: "invalid_credentials" };
}

export function countLocalBreakGlassAccounts(context: TenantAuthContext) {
  if (process.env.LOCAL_AUTH_BREAK_GLASS_ENABLED !== "true") return 0;
  return getLocalAccounts().filter((account) => !account.disabled && sameScope(account.user, context)).length;
}

export function hasLocalBreakGlassAccount(context: TenantAuthContext) {
  return countLocalBreakGlassAccounts(context) > 0;
}
