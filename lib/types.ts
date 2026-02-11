// lib/types.ts
export type MarketType = "match_winner" | "points_spread" | "total_points";
export type OddsFormat = "american" | "decimal" | "implied";

export interface Event {
  id: string;
  name: string;
  category: string;
  startTime: string; // ISO
  polymarketUrl?: string;
  sportsbookUrl?: string;
}

export interface Outcome {
  id: string;
  label: string;
  impliedProb: number; // 0.0 to 1.0 (Decimal)
  decimalOdds: number; // For display
  americanOdds: number; // For display
  source: "polymarket" | "sportsbook";
  bookmaker?: string; // e.g. "DraftKings", "Polymarket"
}

export interface ArbOpportunity {
  id: string;
  event: Event;
  type: MarketType;
  
  sideA: Outcome; // Polymarket "Yes"
  sideB: Outcome; // Sportsbook "No" or "Opponent"
  
  margin: number; // Negative margin = Profit (e.g. -0.05 = 5% arb)
  roi: number;    // % Return on Investment
  
  riskScore: number; // 0-10 (higher = riskier, e.g. execution risk)
}
