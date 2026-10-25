
import { redirect } from "next/navigation";
import { requirePagePermission } from "@/lib/auth/page-authorization";
export default async function Page({params}:{params:Promise<{investigationId:string}>}){await requirePagePermission("network.view");const {investigationId}=await params;redirect(`/alerts/${encodeURIComponent(investigationId)}`);}
