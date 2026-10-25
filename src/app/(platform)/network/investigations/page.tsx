import { redirect } from "next/navigation";
import { requirePagePermission } from "@/lib/auth/page-authorization";
import { NetworkWorkspacePage } from "@/features/network-workspace/network-workspace-page";

export const dynamic = "force-dynamic";
export default async function Page() {
  const user = await requirePagePermission("network.view");
  if (!user) redirect("/login");
  return <NetworkWorkspacePage user={user} view="investigations" />;
}
