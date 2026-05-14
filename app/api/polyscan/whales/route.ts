import { NextResponse } from "next/server";
import { fetchPolyScan } from "@/lib/polymarketscan";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const limit = Number(searchParams.get("limit") || 15);

  const res = await fetchPolyScan<any[]>("whales", { limit }, { timeoutMs: 8000 });

  if (!res.ok) {
    return NextResponse.json({ ok: false, data: [], error: res.error || "upstream_error" }, { status: 200 });
  }

  return NextResponse.json(res);
}
