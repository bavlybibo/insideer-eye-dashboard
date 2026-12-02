import type { ReactNode } from "react";
import { redirect } from "next/navigation";

import { AppShell } from "@/components/layout/app-shell";
import { EmployeeShell } from "@/components/layout/employee-shell";
import { getCurrentAuthSession } from "@/lib/auth/session";
import { resolveEffectivePermissionsForSession } from "@/services/iam/authorization.service";
import { getShellData } from "@/services/shell.service";

export default async function PlatformLayout({ children }: { children: ReactNode }) {
  const verified = await getCurrentAuthSession();
  if (!verified) redirect("/login");
  const { user, session } = verified;
  const effectivePermissions = await resolveEffectivePermissionsForSession(user, session);
  if (user.role === "employee") {
    return <EmployeeShell effectivePermissions={effectivePermissions} user={user}>{children}</EmployeeShell>;
  }

  // Shell data is server-local configuration/provider state. Calling the service
  // directly avoids a loopback HTTP request + second API authentication pass on
  // every client navigation while preserving the /api/shell contract for callers.
  const shell = await getShellData(user);
  return <AppShell effectivePermissions={effectivePermissions} user={user} shell={shell}>{children}</AppShell>;
}
