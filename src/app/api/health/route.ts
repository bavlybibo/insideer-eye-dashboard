import { NextResponse } from "next/server";

import { getRuntimeReadinessEvidence } from "@/platform/runtime/readiness";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  try {
    const readiness = await getRuntimeReadinessEvidence({ recordHeartbeat: true });
    return NextResponse.json({
      status: readiness.status === "ready" ? "ready" : readiness.status,
      version: readiness.version,
      checkedAt: readiness.checkedAt,
    }, { status: readiness.status === "ready" ? 200 : 503, headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({
      status: "unhealthy",
      message: "Production readiness check failed.",
      checkedAt: new Date().toISOString(),
    }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
