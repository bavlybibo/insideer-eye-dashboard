import { Settings } from "lucide-react";
import { redirect } from "next/navigation";

import { LivePage } from "@/components/operational/live-operations-ui";
import { hasPermission } from "@/config/rbac";
import { FocusedSettingsPanel } from "@/features/settings/components/focused-settings-panel";
import { requirePagePermission } from "@/lib/auth/page-authorization";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await requirePagePermission("settings.view");
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "settings.view")) redirect("/unauthorized");

  return (
    <LivePage
      eyebrow="Focused workspace"
      title="Settings"
      description="Local interface preferences plus clear runtime boundaries. Server-side security settings stay versioned and audited through their owning workspace."
      observedAt={new Date().toISOString()}
      actions={<Settings className="size-5 text-primary" />}
    >
      <FocusedSettingsPanel />
    </LivePage>
  );
}
