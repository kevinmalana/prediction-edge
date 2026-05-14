import { NextResponse } from "next/server";
import { fetchPolyScan } from "@/lib/polymarketscan";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const type = searchParams.get("type") || "pnl"; // pnl | volume | roi
  const limit = Number(searchParams.get("limit") || 15);

  const res = await fetchPolyScan<any[]>("leaderboard", { type, limit }, { timeoutMs: 8000 });

  if (!res.ok) {
    return NextResponse.json({ ok: false, data: [], error: res.error || "upstream_error" }, { status: 200 });
  }

  return NextResponse.json(res);
}
