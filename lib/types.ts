// lib/types.ts
export type MarketType = "match_winner" | "points_spread" | "total_points" | "bundle" | "betfair_arb";
export type OddsFormat = "american" | "decimal" | "implied";
export type ArbSource = "pred_vs_pred" | "book_vs_book" | "betfair_vs_book" | "bundle" | "tri_arb" | "high_prob" | "listing" | "poly_vs_book" | "nothing_happens";

export interface Event {
  id: string;
  name: string;
  category: string;
  startTime: string; // ISO
  endTime?: string; // ISO
  polymarketUrl?: string;
  sportsbookUrl?: string;
}

export interface Outcome {
  id: string;
  label: string;
  impliedProb: number; // 0.0 to 1.0 (Decimal)
  decimalOdds: number; // For display
  americanOdds: number; // For display
  source: "polymarket" | "sportsbook" | "betfair";
  bookmaker?: string;
}

export interface ArbOpportunity {
  id: string;
  event: Event;
  type: MarketType;
  arbSource: ArbSource;

  sideA: Outcome;
  sideB: Outcome;

  margin: number;
  roi: number;

  riskScore: number;
  liquidity?: number;
  timeToExpiry?: string;
}
