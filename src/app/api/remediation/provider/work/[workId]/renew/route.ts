import { NextResponse } from "next/server";

import { readBoundedJson } from "@/lib/api/bounded-body";
import { authenticateRemediationProvider, renewRemediationProviderWork } from "@/services/remediation";

export async function POST(request: Request, context: { params: Promise<{ workId: string }> }) {
  const auth = await authenticateRemediationProvider(request);
  if (!auth.ok) return NextResponse.json({ error: auth.message }, { status: auth.status, headers: { "cache-control": "no-store" } });
  const body = await readBoundedJson(request, 8_192);
  if (!body.ok || !body.data || typeof body.data !== "object") return NextResponse.json({ error: body.ok ? "Invalid renewal body." : body.message }, { status: 422 });
  const input = body.data as Record<string, unknown>;
  const leaseToken = typeof input.leaseToken === "string" ? input.leaseToken.trim() : "";
  const leaseMs = typeof input.leaseMs === "number" && Number.isFinite(input.leaseMs) ? Math.trunc(input.leaseMs) : undefined;
  if (!leaseToken || leaseToken.length > 256) return NextResponse.json({ error: "leaseToken is required." }, { status: 422 });
  try {
    const { workId } = await context.params;
    const result = await renewRemediationProviderWork(auth.identity, { workId, leaseToken, leaseMs });
    return NextResponse.json(result, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Provider lease renewal failed." }, { status: 409, headers: { "cache-control": "no-store" } });
  }
}
