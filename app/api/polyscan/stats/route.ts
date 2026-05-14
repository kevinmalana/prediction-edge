import { NextResponse } from "next/server";
import { fetchPolyScan } from "@/lib/polymarketscan";

export async function GET() {
  const res = await fetchPolyScan<any>("stats", {}, { timeoutMs: 5000 });
  return NextResponse.json(res);
}
