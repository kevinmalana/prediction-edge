// lib/polymarket.ts — Upgraded: pagination (100 markets), CLOB book support, bundle arb scanner

interface GammaMarket {
  id: string;
  question: string;
  outcomes: string;
  outcomePrices: string;
  bestBid: number;
  bestAsk: number;
  liquidity: number;
  clobTokenIds?: string;
  conditionId?: string;
}

interface GammaEvent {
  id: string;
  title: string;
  slug: string;
  icon: string;
  markets: GammaMarket[];
  startDate: string;
  endDate?: string;
  tags?: { label: string }[];
}

export interface PolymarketContract {
  id: string;
  name: string;
  category: string;
  startTime: string;
  endTime?: string;
  polymarketUrl: string;
  realMoney: true;
  _market: {
    question: string;
    outcomes: string[];
    prices: number[];
    bestAsk: number;
    bestBid: number;
    liquidity: number;
    spread: number;
    tokenIds: string[];
  };
}

export interface PolymarketMultiOutcomeEvent {
  eventId: string;
  title: string;
  slug: string;
  outcomes: {
    marketId: string;
    question: string;
    bestAsk: number;
    bestBid: number;
    tokenId: string;
    liquidity: number;
  }[];
  totalAskCost: number;
  bundleRoi: number;
}

async function fetchGammaPage(offset: number, limit: number): Promise<GammaEvent[]> {
  try {
    const res = await fetch(
      `https://gamma-api.polymarket.com/events?limit=${limit}&active=true&closed=false&offset=${offset}`,
      { next: { revalidate: 30 } }
    );
    if (!res.ok) return [];
    return await res.json();
  } catch {
    return [];
  }
}

export async function fetchPolymarketData(): Promise<PolymarketContract[]> {
  try {
    // Fetch up to 200 events via 4 pages
    const [page1, page2, page3, page4] = await Promise.all([
      fetchGammaPage(0, 50),
      fetchGammaPage(50, 50),
      fetchGammaPage(100, 50),
      fetchGammaPage(150, 50),
    ]);
    const allEvents = [...page1, ...page2, ...page3, ...page4];

    const contracts: PolymarketContract[] = [];

    for (const e of allEvents) {
      const market = e.markets[0];
      if (!market) continue;

      let outcomes: string[] = [];
      let prices: string[] = [];
      let tokenIds: string[] = [];
      try {
        outcomes = JSON.parse(market.outcomes);
        prices = JSON.parse(market.outcomePrices);
      } catch {
        outcomes = ["Yes", "No"];
        prices = ["0.5", "0.5"];
      }
      try {
        tokenIds = market.clobTokenIds ? JSON.parse(market.clobTokenIds) : [];
      } catch {
        tokenIds = [];
      }

      const priceVal = prices[0] ? Number(prices[0]) : 0.5;
      const spread = Math.max(0, (market.bestAsk || 1) - (market.bestBid || 0));

      contracts.push({
        id: e.id,
        name: e.title,
        category: e.tags?.[0]?.label || "General",
        startTime: e.startDate || new Date().toISOString(),
        endTime: e.endDate,
        polymarketUrl: `https://polymarket.com/event/${e.slug}`,
        realMoney: true,
        _market: {
          question: market.question,
          outcomes,
          prices: [priceVal],
          bestAsk: market.bestAsk || priceVal,
          bestBid: market.bestBid || priceVal,
          liquidity: market.liquidity || 0,
          spread,
          tokenIds,
        },
      });
    }

    return contracts;
  } catch (e) {
    console.error("Polymarket fetch error:", e);
    return [];
  }
}

// Bundle arb scanner: finds multi-outcome events where sum of ask prices < $1.00
export async function fetchPolymarketBundleOpportunities(): Promise<PolymarketMultiOutcomeEvent[]> {
  try {
    const [page1, page2] = await Promise.all([
      fetchGammaPage(0, 50),
      fetchGammaPage(50, 50),
    ]);
    const allEvents = [...page1, ...page2];
    const multiOutcome: PolymarketMultiOutcomeEvent[] = [];

    for (const e of allEvents) {
      if (e.markets.length < 3) continue;

      const outcomes: PolymarketMultiOutcomeEvent["outcomes"] = [];

      for (const market of e.markets) {
        let prices: string[] = [];
        let tokenIds: string[] = [];
        try { prices = JSON.parse(market.outcomePrices); } catch { prices = ["0.5"]; }
        try { tokenIds = market.clobTokenIds ? JSON.parse(market.clobTokenIds) : []; } catch { tokenIds = []; }

        const yesAsk = market.bestAsk || Number(prices[0]) || 0.5;

        outcomes.push({
          marketId: market.id,
          question: market.question,
          bestAsk: yesAsk,
          bestBid: market.bestBid || 0,
          tokenId: tokenIds[0] || "",
          liquidity: market.liquidity || 0,
        });
      }

      const totalAskCost = outcomes.reduce((sum, o) => sum + o.bestAsk, 0);

      // Bundle arb: buy all outcomes for < $1.00, guaranteed $1.00 payout
      if (totalAskCost < 0.99) {
        const bundleRoi = (1 - totalAskCost) / totalAskCost;
        const minLiquidity = Math.min(...outcomes.map((o) => o.liquidity));
        const maxSpread = Math.max(...outcomes.map((o) => {
          const ask = o.bestAsk || 0.5;
          const bid = o.bestBid || 0;
          return ask - bid;
        }));

        // Require: $200+ liquidity per outcome, spread < 10¢, at least 2% edge
        if (minLiquidity >= 200 && maxSpread < 0.10 && bundleRoi > 0.02) {
          multiOutcome.push({
            eventId: e.id,
            title: e.title,
            slug: e.slug,
            outcomes,
            totalAskCost,
            bundleRoi,
          });
        }
      }
    }

    return multiOutcome.sort((a, b) => b.bundleRoi - a.bundleRoi);
  } catch (e) {
    console.error("Bundle scan error:", e);
    return [];
  }
}
