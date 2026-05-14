import { NextResponse } from "next/server";
import { fetchPolyScan } from "@/lib/polymarketscan";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q");

  if (!q) return NextResponse.json({ ok: true, data: [] });

  const res = await fetchPolyScan<any[]>("search", { q }, { timeoutMs: 8000 });
  return NextResponse.json(res);
}
