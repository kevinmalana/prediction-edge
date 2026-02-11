import { NextResponse } from "next/server";
import { fetchPolymarketData } from "@/lib/polymarket";
import { fetchManifoldMarkets } from "@/lib/manifold";
import { fetchKalshiMarkets } from "@/lib/kalshi";

type MarketRow = {
  id: string;
  source: "Polymarket" | "Manifold" | "Kalshi";
  title: string;
  category: string;
  probability: number;
  decimalOdds: number;
  liquidityScore: number;
  trendingScore: number;
  link: string;
  tag: "Top" | "Trending";
};

const clamp = (n: number, min = 0.01, max = 0.99) => Math.max(min, Math.min(max, n));

export async function GET() {
  try {
    const [polyRaw, maniRaw, kalshiRaw] = await Promise.all([
      fetchPolymarketData(),
      fetchManifoldMarkets(60),
      fetchKalshiMarkets(60),
    ]);

    const polyRows: MarketRow[] = (polyRaw as any[]).map((m) => {
      const p = clamp(Number(m?._market?.prices?.[0]) || 0.5);
      const bid = Number(m?._market?.bestBid) || 0;
      const ask = Number(m?._market?.bestAsk) || 1;
      const spread = Math.max(0, ask - bid);
      const liquidity = Number(m?._market?.liquidity) || 0;
      return {
        id: `poly-${m.id}`,
        source: "Polymarket",
        title: m.name,
        category: m.category || "Prediction",
        probability: p,
        decimalOdds: Number((1 / p).toFixed(2)),
        liquidityScore: liquidity,
        trendingScore: Number((Math.max(0, 1 - spread) * 100).toFixed(2)),
        link: m.polymarketUrl || "https://polymarket.com",
        tag: "Top",
      };
    });

    const manifoldRows: MarketRow[] = maniRaw.map((m) => {
      const p = clamp(m.probability || 0.5);
      const nearMid = 1 - Math.abs(0.5 - p); // quick proxy for active contention
      return {
        id: m.id,
        source: "Manifold",
        title: m.name,
        category: m.category || "Prediction",
        probability: p,
        decimalOdds: Number((1 / p).toFixed(2)),
        liquidityScore: 0,
        trendingScore: Number((nearMid * 100).toFixed(2)),
        link: m.url,
        tag: "Trending",
      };
    });

    const kalshiRows: MarketRow[] = kalshiRaw.map((m) => {
      const p = clamp(m.probability || 0.5);
      const nearMid = 1 - Math.abs(0.5 - p);
      return {
        id: m.id,
        source: "Kalshi",
        title: m.name,
        category: m.category || "Prediction",
        probability: p,
        decimalOdds: Number((1 / p).toFixed(2)),
        liquidityScore: 0,
        trendingScore: Number((nearMid * 100).toFixed(2)),
        link: m.url,
        tag: "Trending",
      };
    });

    const all = [...polyRows, ...manifoldRows, ...kalshiRows];

    const top = [...all]
      .sort((a, b) => (b.liquidityScore + b.trendingScore) - (a.liquidityScore + a.trendingScore))
      .slice(0, 30)
      .map((x, i) => ({ ...x, tag: i < 15 ? "Top" : "Trending" as const }));

    return NextResponse.json(top);
  } catch {
    return NextResponse.json([]);
  }
}
