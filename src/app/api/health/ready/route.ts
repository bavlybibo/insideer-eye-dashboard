import { NextResponse } from "next/server";

import { getRuntimeReadinessEvidence } from "@/platform/runtime/readiness";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  try {
    const evidence = await getRuntimeReadinessEvidence({ recordHeartbeat: true });
    return NextResponse.json({
      status: evidence.status,
      version: evidence.version,
      checkedAt: evidence.checkedAt,
    }, {
      status: evidence.status === "ready" ? 200 : 503,
      headers: { "cache-control": "no-store" },
    });
  } catch {
    return NextResponse.json({
      status: "unhealthy",
      message: "Production readiness evidence could not be collected.",
      checkedAt: new Date().toISOString(),
    }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
