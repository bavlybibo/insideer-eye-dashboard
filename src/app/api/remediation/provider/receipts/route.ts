import { NextResponse } from "next/server";

import { readJsonBody } from "@/lib/api/request";

import { remediationProviderReceiptSchema } from "@/schemas/remediation.schema";
import { applyPatchProviderReceipt, applyPrivilegeProviderReceipt, authenticateRemediationProvider } from "@/services/remediation";

export async function POST(request: Request) {
  const auth = await authenticateRemediationProvider(request);
  if (!auth.ok) return NextResponse.json({ error: auth.message }, { status: auth.status, headers: { "cache-control": "no-store" } });
  const body = await readJsonBody(request, 64 * 1024);
  if (!body.ok) return NextResponse.json({ error: body.message }, { status: 400, headers: { "cache-control": "no-store" } });
  const parsed = remediationProviderReceiptSchema.safeParse(body.data);
  if (!parsed.success) return NextResponse.json({ error: "Invalid provider receipt.", issues: parsed.error.issues }, { status: 422 });
  try {
    const result = parsed.data.kind === "patch"
      ? await applyPatchProviderReceipt(auth.identity, parsed.data)
      : await applyPrivilegeProviderReceipt(auth.identity, parsed.data);
    return NextResponse.json({ accepted: true, result }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Provider receipt failed." }, { status: 400, headers: { "cache-control": "no-store" } });
  }
}
