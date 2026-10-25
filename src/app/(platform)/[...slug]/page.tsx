import { notFound, redirect } from "next/navigation";

import {
  EmployeeCompanionWorkspace,
  type EmployeeCompanionView,
} from "@/features/users/components/employee-companion-workspace";
import { requirePagePermission } from "@/lib/auth/page-authorization";
import { getSupportForUser } from "@/services/support-query.service";
import { getUserManagementData } from "@/services/user.service";

const employeeViews = new Set<EmployeeCompanionView>([
  "employee",
  "my-device",
  "my-notifications",
  "my-support",
  "privacy-access",
  "my-settings",
]);

export default async function FocusedRoute({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string[] }>;
  searchParams: Promise<{ case?: string }>;
}) {
  const { slug } = await params;
  const view = slug.join("/") as EmployeeCompanionView;
  if (!employeeViews.has(view)) notFound();

  const user = await requirePagePermission("employee.portal");
  if (!user) redirect("/login");
  if (user.role !== "employee") notFound();

  const directory = await getUserManagementData(user);
  const person =
    directory.users.find((item) => item.identityContext?.iamUserId === user.id) ??
    directory.users.find((item) => item.email.toLowerCase() === user.email.toLowerCase());
  const endpointKeys = person?.identityContext?.endpointUserKeys ?? [];
  const agentIds = person?.devices
    .map((device) => device.agentId)
    .filter((value): value is string => Boolean(value)) ?? [];
  let support = { tickets: [], messages: [], sessions: [] } as Awaited<ReturnType<typeof getSupportForUser>>;

  if (process.env.DATABASE_RUNTIME_URL || process.env.DATABASE_URL) {
    try {
      support = await getSupportForUser(user, user.id, endpointKeys, agentIds);
    } catch {
      support = { tickets: [], messages: [], sessions: [] };
    }
  }

  return (
    <EmployeeCompanionWorkspace
      person={person}
      selectedCase={(await searchParams).case}
      support={support}
      user={user}
      view={view}
    />
  );
}
