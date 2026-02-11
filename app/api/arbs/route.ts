import { NextResponse } from "next/server";
import { fetchArbs } from "@/lib/api";

export async function GET() {
  const arbs = await fetchArbs();
  return NextResponse.json(arbs);
}
