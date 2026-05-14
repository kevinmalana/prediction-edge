// lib/manifold.ts — SIGNAL ONLY: Manifold uses play money (Mana), NOT real money
// Kept for the Markets tab display but excluded from arb calculations

interface ManifoldMarket {
  id: string;
  question: string;
  url?: string;
  probability?: number;
  closeTime?: number;
  isResolved?: boolean;
  outcomeType?: string;
  groupSlugs?: string[];
}

export interface ExternalPredictionMarket {
  id: string;
  name: string;
  category: string;
  startTime: string;
  url: string;
  probability: number;
  source: "Manifold" | "Kalshi";
  realMoney: boolean;
}

export async function fetchManifoldMarkets(limit = 60): Promise<ExternalPredictionMarket[]> {
  try {
    const res = await fetch(`https://api.manifold.markets/v0/markets?limit=${limit}`, { next: { revalidate: 60 } });
    if (!res.ok) return [];

    const data: ManifoldMarket[] = await res.json();
    return data
      .filter((m) => !m.isResolved && typeof m.probability === "number")
      .map((m) => ({
        id: `manifold-${m.id}`,
        name: m.question,
        category: m.groupSlugs?.[0] || "Prediction",
        startTime: m.closeTime ? new Date(m.closeTime).toISOString() : new Date().toISOString(),
        url: m.url || `https://manifold.markets/market/${m.id}`,
        probability: Number(m.probability ?? 0.5),
        source: "Manifold" as const,
        // CRITICAL: Manifold is play money — never use in arb pipeline
        realMoney: false,
      }));
  } catch {
    return [];
  }
}
