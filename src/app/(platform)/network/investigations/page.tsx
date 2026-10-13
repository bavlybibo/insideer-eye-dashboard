
import { redirect } from "next/navigation";
import { LiveNetworkView } from "@/features/network-live/live-network-view";
import { requirePagePermission } from "@/lib/auth/page-authorization";
import { getLiveNetworkWorkspace } from "@/services/operational-network.service";
export const dynamic = "force-dynamic";
export default async function Page(){const user=await requirePagePermission("network.view");if(!user)redirect("/login");const {data,alerts,sensors}=await getLiveNetworkWorkspace(user);return <LiveNetworkView data={data} alerts={alerts} sensors={sensors} view="investigations"/>;}
