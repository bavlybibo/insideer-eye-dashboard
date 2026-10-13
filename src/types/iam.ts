import type { UserRole } from "@/types/user";
import type { EntityScope } from "@/types/tenancy";

export type IamIdentitySource = "oidc" | "scim" | "local_break_glass" | "admin";

export type IamUser = EntityScope & {
  id: string;
  externalId?: string;
  userName: string;
  email: string;
  displayName: string;
  active: boolean;
  role: UserRole;
  department: string;
  source: IamIdentitySource;
  oidcIssuer?: string;
  oidcSubject?: string;
  locale?: string;
  timeZone?: string;
  version: number;
  authzVersion: number;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
};

export type IamGroup = EntityScope & {
  id: string;
  externalId?: string;
  displayName: string;
  source: "LOCAL" | "OIDC_CLAIM" | "SCIM";
  ownership: "LOCAL" | "EXTERNAL";
  state: "ACTIVE" | "DISABLED" | "TOMBSTONED";
  providerId?: string;
  version: number;
  authzVersion: number;
  createdAt: string;
  updatedAt: string;
  members: string[];
};
