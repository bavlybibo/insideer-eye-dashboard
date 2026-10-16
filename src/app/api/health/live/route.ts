import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  return NextResponse.json({
    status: "live",
    version: process.env.NEXT_PUBLIC_APP_VERSION ?? "0.63.3-r13.5-product-language-states",
    checkedAt: new Date().toISOString(),
  }, { status: 200, headers: { "cache-control": "no-store" } });
}
