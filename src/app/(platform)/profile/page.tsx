import { KeyRound, ShieldCheck, UserRound } from "lucide-react";
import { redirect } from "next/navigation";

import { LivePage, MetricGrid } from "@/components/operational/live-operations-ui";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requirePagePermission } from "@/lib/auth/page-authorization";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const user = await requirePagePermission("employee.portal");
  if (!user) redirect("/login");
  const employee = user.role === "employee";

  const identityRows = [
    ["Name", user.name],
    ["Email", user.email],
    ["Role", user.roleLabel],
    ["Department", user.department],
    ["Locale", user.locale ?? "Not set"],
    ["Time zone", user.timeZone ?? "Browser / server default"],
  ];
  const operatorScopeRows = employee ? [] : [
    ["Tenant", user.tenantId],
    ["Organization", user.organizationId],
    ["Environment", user.environmentId],
  ];
  const rows = [...identityRows, ...operatorScopeRows];

  return (
    <LivePage
      eyebrow={employee ? "Employee account" : "Authenticated operator"}
      title="Profile"
      description={employee
        ? "Your signed-in identity and account context. No synthetic HR profile is merged into this page."
        : "The identity currently signed in to this control plane. No synthetic HR profile is merged into this page."}
      observedAt={new Date().toISOString()}
    >
      <MetricGrid items={[
        { label: "Session identity", value: user.initials, detail: user.email, icon: UserRound, tone: "success" },
        { label: "Role", value: user.roleLabel, detail: employee ? "Access level for your employee portal" : "RBAC authority used by the dashboard", icon: ShieldCheck, tone: "info" },
        employee
          ? { label: "Department", value: user.department, detail: "Your current account context", icon: KeyRound, tone: "info" }
          : { label: "Environment", value: user.environmentId, detail: user.organizationId, icon: KeyRound, tone: "info" },
      ]} />

      <Card className="mt-5">
        <CardHeader><CardTitle>Identity and scope</CardTitle></CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map(([label, value]) => (
            <div className="rounded-xl border border-border/70 bg-background/40 p-4" key={label}>
              <span className="text-xs text-muted-foreground">{label}</span>
              <strong className="mt-1 block break-all text-sm">{value}</strong>
            </div>
          ))}
        </CardContent>
      </Card>
    </LivePage>
  );
}
