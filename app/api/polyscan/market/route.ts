import { NextResponse } from "next/server";
import { fetchPolyScan } from "@/lib/polymarketscan";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const slug = searchParams.get("slug");
  const id = searchParams.get("id");

  if (!slug && !id) {
    return NextResponse.json({ ok: false, error: "missing_slug_or_id" }, { status: 400 });
  }

  const res = await fetchPolyScan<any>("market", { slug: slug || undefined, id: id || undefined }, { timeoutMs: 8000 });

  if (!res.ok) {
    return NextResponse.json({ ok: false, data: null, error: res.error || "upstream_error" }, { status: 200 });
  }

  return NextResponse.json(res);
}
