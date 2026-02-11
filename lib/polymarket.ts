// lib/polymarket.ts
interface GammaMarket {
  id: string;
  question: string;
  outcomes: string; // JSON string "[\"Yes\", \"No\"]"
  outcomePrices: string; // JSON string "[\"0.5\", \"0.5\"]"
  bestBid: number;
  bestAsk: number;
  liquidity: number;
}

interface GammaEvent {
  id: string;
  title: string;
  slug: string;
  icon: string;
  markets: GammaMarket[];
  startDate: string;
  tags?: { label: string }[];
}

export async function fetchPolymarketData() {
  try {
    const res = await fetch("https://gamma-api.polymarket.com/events?limit=20&active=true&closed=false&offset=0", { 
      next: { revalidate: 30 } 
    });
    
    if (!res.ok) throw new Error("Failed to fetch Polymarket data");
    
    const data: GammaEvent[] = await res.json();
    
    return data.map(e => {
      const market = e.markets[0]; 
      if (!market) return null;

      let outcomes: string[] = [];
      let prices: string[] = [];
      try {
        outcomes = JSON.parse(market.outcomes);
        prices = JSON.parse(market.outcomePrices);
      } catch (err) {
        outcomes = ["Yes", "No"];
        prices = ["0.5", "0.5"];
      }
      
      const priceVal = prices[0] ? Number(prices[0]) : 0.5;

      return {
        id: e.id,
        name: e.title,
        category: e.tags?.[0]?.label || "General",
        startTime: e.startDate || new Date().toISOString(),
        polymarketUrl: `https://polymarket.com/event/${e.slug}`,
        _market: {
          question: market.question,
          outcomes,
          prices: [priceVal], // Just store the 'Yes' price or main outcome price
          bestAsk: market.bestAsk,
          bestBid: market.bestBid,
          liquidity: market.liquidity || 0
        }
      };
    }).filter(Boolean);
  } catch (e) {
    console.error(e);
    return [];
  }
}
