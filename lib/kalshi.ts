// lib/kalshi.ts — Fixed: uses bid/ask (executable prices), not midpoint

import type { ExternalPredictionMarket } from "./manifold";

interface KalshiMarket {
  ticker: string;
  title: string;
  // Old v1 fields (cents)
  yes_bid?: number;
  yes_ask?: number;
  // New v2 fields (dollars as string or number)
  yes_bid_dollars?: string | number;
  yes_ask_dollars?: string | number;
  open_time?: string;
  close_time?: string;
  event_ticker?: string;
  volume?: number;
  status?: string;
}

export interface KalshiContract extends ExternalPredictionMarket {
  yesBid: number;   // actual bid price (sell YES)
  yesAsk: number;   // actual ask price (buy YES)
  spread: number;   // ask - bid
  realMoney: true;
}

// Fetch events first, then get markets per event — avoids MVE combo market spam
export async function fetchKalshiMarkets(limit = 200): Promise<KalshiContract[]> {
  try {
    // Step 1: Fetch events (paginated)
    const allEvents: { event_ticker: string; title: string; category?: string }[] = [];
    let eventCursor = "";
    for (let page = 0; page < 5 && allEvents.length < 100; page++) {
      const url = new URL("https://api.elections.kalshi.com/trade-api/v2/events");
      url.searchParams.set("limit", "50");
      if (eventCursor) url.searchParams.set("cursor", eventCursor);

      const res = await fetch(url.toString(), { next: { revalidate: 120 } });
      if (!res.ok) break;
      const json = await res.json();
      const events = json?.events || [];
      allEvents.push(...events);
      eventCursor = json?.cursor || "";
      if (!eventCursor || events.length === 0) break;
    }

    if (allEvents.length === 0) return [];

    // Step 2: Fetch markets for each event (batch of top events by category variety)
    const allContracts: KalshiContract[] = [];
    const batchSize = 15; // fetch 15 events' markets at a time

    for (let i = 0; i < Math.min(allEvents.length, 60) && allContracts.length < limit; i += batchSize) {
      const batch = allEvents.slice(i, i + batchSize);
      const marketPromises = batch.map(async (evt) => {
        try {
          const res = await fetch(
            `https://api.elections.kalshi.com/trade-api/v2/markets?event_ticker=${evt.event_ticker}&limit=20`,
            { next: { revalidate: 60 } }
          );
          if (!res.ok) return [];
          const json = await res.json();
          return (json?.markets || []).map((m: any) => ({ ...m, _eventTitle: evt.title, _eventCategory: evt.category }));
        } catch { return []; }
      });

      const batchResults = await Promise.allSettled(marketPromises);
      for (const r of batchResults) {
        if (r.status !== "fulfilled") continue;
        for (const m of r.value) {
          const yesBidRaw = m.yes_bid_dollars ?? m.yes_bid;
          const yesAskRaw = m.yes_ask_dollars ?? m.yes_ask;
          const yesBid = Number(yesBidRaw) || 0;
          const yesAsk = Number(yesAskRaw) || 0;

          // Skip markets with no real prices
          if (yesBid <= 0 && yesAsk <= 0) continue;

          // Prices are already in dollars (0.01–0.99)
          const clampedBid = Math.max(0.01, Math.min(0.99, yesBid));
          const clampedAsk = Math.max(0.01, Math.min(0.99, yesAsk));
          const spread = clampedAsk - clampedBid;

          // Use yes_sub_title for specific outcome name (e.g. "Matteo Zuppi")
          const outcome = m.yes_sub_title || m.no_sub_title || "";
          const name = outcome
            ? `${m._eventTitle}: ${outcome}`
            : m.title || m.ticker;

          allContracts.push({
            id: `kalshi-${m.ticker}`,
            name,
            category: m._eventCategory || m.event_ticker?.replace(/-\d+.*$/, "") || "Prediction",
            startTime: m.close_time || m.open_time || new Date().toISOString(),
            url: `https://kalshi.com/markets/${(m.event_ticker || "").toLowerCase()}`,
            probability: Number(clampedAsk.toFixed(3)),
            source: "Kalshi" as const,
            yesBid: clampedBid,
            yesAsk: clampedAsk,
            spread,
            realMoney: true as const,
          });
        }
      }
    }

    return allContracts.slice(0, limit);
  } catch {
    return [];
  }
}
