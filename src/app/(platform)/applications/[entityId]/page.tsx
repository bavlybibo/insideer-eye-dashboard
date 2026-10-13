
import { Activity, Cpu, Network, ShieldAlert } from "lucide-react";
import { notFound, redirect } from "next/navigation";
import { LivePage, MetricGrid } from "@/components/operational/live-operations-ui";
import { StatusLabel } from "@/components/ui/badge";
import { requirePagePermission } from "@/lib/auth/page-authorization";
import { getLiveApplication } from "@/services/operational-views.service";
export const dynamic="force-dynamic";
export default async function Page({params}:{params:Promise<{entityId:string}>}){const user=await requirePagePermission("applications.view");if(!user)redirect("/login");const {entityId}=await params;const app=await getLiveApplication(user,entityId);if(!app)notFound();return <LivePage eyebrow="Provider-observed application" title={app.name} description="Application activity is derived from process start, stop and network attribution events. It is not software inventory from an EDR provider." observedAt={app.lastSeenAt}><MetricGrid items={[
{label:"State",value:app.running?"Running":"Stopped",detail:`Last observed ${new Date(app.lastSeenAt).toLocaleString()}`,icon:Activity,tone:app.running?"success":"info"},
{label:"Starts",value:app.starts,detail:`${app.stops} stop observations`,icon:Cpu,tone:"info"},
{label:"Network paths",value:app.networkPaths,detail:`Observed across ${app.devices} device(s)`,icon:Network,tone:"info"},
{label:"Elevated signals",value:app.elevatedSignals,detail:app.privilegedObserved?"Privileged execution was observed":"No privileged execution reported",icon:ShieldAlert,tone:app.elevatedSignals?"warning":"success"},
]}/><section className="mt-5 rounded-2xl border border-border/70 bg-card p-5"><h2 className="text-lg font-semibold">Evidence boundary</h2><div className="mt-4 grid gap-3 text-sm sm:grid-cols-2"><p><span className="text-muted-foreground">First seen</span><br/>{new Date(app.firstSeenAt).toLocaleString()}</p><p><span className="text-muted-foreground">Users</span><br/>{app.users}</p><p><span className="text-muted-foreground">Devices</span><br/>{app.devices}</p><p><StatusLabel tone="success">Native Agent telemetry</StatusLabel></p></div></section></LivePage>}
