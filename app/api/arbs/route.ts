import { NextResponse } from "next/server";
import { fetchArbs, fetchLatencyAlerts, fetchPlatformStatus, updateArbTracker, getMissedArbs } from "@/lib/api";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const type = searchParams.get("type");
  const alerts = searchParams.get("alerts");

  // Missed arbs history (reads from Supabase)
  if (type === "missed") {
    const missed = await getMissedArbs();
    return NextResponse.json(missed);
  }

  // Platform health status
  if (type === "status") {
    const status = await fetchPlatformStatus();
    return NextResponse.json(status);
  }

  // Latency alerts — full data for the Speed Edge tab
  if (type === "latency") {
    const latencyAlerts = await fetchLatencyAlerts();
    return NextResponse.json(latencyAlerts);
  }

  // Simplified alerts for Telegram/WhatsApp bots (James)
  // GET /api/arbs?alerts=true
  if (alerts === "true") {
    const latencyAlerts = await fetchLatencyAlerts();
    const simplified = latencyAlerts
      .filter((a) => a.confidence !== "LOW")
      .map((a) => ({
        text: a.alertText,
        urgency: a.confidence,
        divergence: a.divergence,
        polyUrl: a.polyUrl,
        kalshiUrl: a.kalshiUrl,
      }));
    return NextResponse.json(simplified);
  }

  // Default: regular arbs (also updates missed arb tracker)
  const arbs = await fetchArbs();
  updateArbTracker(arbs);
  return NextResponse.json(arbs);
}
