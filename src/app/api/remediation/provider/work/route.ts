import { NextResponse } from "next/server";

import { authenticateRemediationProvider, claimRemediationProviderWork } from "@/services/remediation";

export async function GET(request: Request) {
  const auth = await authenticateRemediationProvider(request);
  if (!auth.ok) return NextResponse.json({ error: auth.message }, { status: auth.status, headers: { "cache-control": "no-store" } });
  const url = new URL(request.url);
  const limit = Number(url.searchParams.get("limit") ?? "25");
  try {
    return NextResponse.json(await claimRemediationProviderWork(auth.identity, limit), { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Provider work claim failed." }, { status: 500, headers: { "cache-control": "no-store" } });
  }
}
