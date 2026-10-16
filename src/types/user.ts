import type { EntityScope } from "@/types/tenancy";

export type UserRole =
  | "super_admin"
  | "it_admin"
  | "soc_analyst"
  | "it_operator"
  | "employee";

export type SessionUser = EntityScope & {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  roleLabel: string;
  initials: string;
  department: string;
  timeZone?: string;
  locale?: string;
};
