import type { ExternalPredictionMarket } from "./manifold";

interface KalshiMarket {
  ticker: string;
  title: string;
  yes_bid?: number;
  yes_ask?: number;
  open_time?: string;
  close_time?: string;
  event_ticker?: string;
}

export async function fetchKalshiMarkets(limit = 25): Promise<ExternalPredictionMarket[]> {
  try {
    const res = await fetch(`https://api.elections.kalshi.com/trade-api/v2/markets?status=active&limit=${limit}`, { next: { revalidate: 60 } });
    if (!res.ok) return [];

    const json = await res.json();
    const markets: KalshiMarket[] = Array.isArray(json?.markets) ? json.markets : [];

    return markets
      .map((m) => {
        const yesBid = typeof m.yes_bid === "number" ? m.yes_bid : 50;
        const yesAsk = typeof m.yes_ask === "number" ? m.yes_ask : yesBid;
        const mid = Math.max(1, Math.min(99, Math.round((yesBid + yesAsk) / 2)));
        return {
          id: `kalshi-${m.ticker}`,
          name: m.title || m.ticker,
          category: m.event_ticker?.slice(0, 6) || "Prediction",
          startTime: m.close_time || m.open_time || new Date().toISOString(),
          url: `https://kalshi.com/markets/${(m.event_ticker || "").toLowerCase()}`,
          probability: Number((mid / 100).toFixed(3)),
          source: "Kalshi" as const,
        } satisfies ExternalPredictionMarket;
      });
  } catch {
    return [];
  }
}
