import { NextResponse } from "next/server";
import { fetchPolyScan } from "@/lib/polymarketscan";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const wallet = searchParams.get("wallet");

  if (!wallet) {
    return NextResponse.json({ ok: false, error: "missing_wallet" }, { status: 400 });
  }

  const res = await fetchPolyScan<any>("trader", { wallet }, { timeoutMs: 8000 });

  if (!res.ok) {
    return NextResponse.json({ ok: false, data: null, error: res.error || "upstream_error" }, { status: 200 });
  }

  return NextResponse.json(res);
}
