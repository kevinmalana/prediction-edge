export function cn(...classes: (string | undefined | null | false)[]) {
  return classes.filter(Boolean).join(" ");
}

export function formatPercent(val: number, decimals = 2) {
  return `${(val * 100).toFixed(decimals)}%`;
}

export function formatCurrency(val: number, decimals = 2) {
  return `$${val.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;
}

// Odds Conversion
export function americanToImpliedProb(odds: number): number {
  if (odds > 0) {
    return 100 / (odds + 100);
  } else {
    return Math.abs(odds) / (Math.abs(odds) + 100);
  }
}

export function decimalToImpliedProb(odds: number): number {
  return 1 / odds;
}

export function impliedProbToAmerican(prob: number): number {
  if (prob >= 0.5) {
    return -Math.round((prob / (1 - prob)) * 100);
  } else {
    return Math.round(((1 - prob) / prob) * 100);
  }
}

export function calculateArbProfit(probA: number, probB: number): number {
  const totalProb = probA + probB;
  if (totalProb >= 1) return 0; // No arb (vig > margin)
  // ROI = (1 / TotalProb) - 1
  return (1 / totalProb) - 1;
}

// Calculator Logic
export function calculateHedge(bankroll: number, probA: number, probB: number) {
  // Simple sizing: bet proportional to prob (Kelly-ish or simple proportional for guaranteed profit)
  // For guaranteed profit (Zero-Risk Arb):
  // BetA * OddsA = BetB * OddsB = TotalReturn
  
  // Implied odds (Decimal) = 1 / prob
  const decimalA = 1 / probA;
  const decimalB = 1 / probB;
  
  // Total Stake = BetA + BetB
  // BetA = (TotalStake * DecimalB) / (DecimalA + DecimalB) -- wait, simpler:
  // BetA = (TotalStake * ProbA) / (ProbA + ProbB) ?? No.
  
  // Correct Arb Sizing:
  // Invest proportional to the inverse of odds (which is probability normalized to sum < 1)
  // BetA = (TotalStake * (1/DecimalA)) / ((1/DecimalA) + (1/DecimalB))
  //      = (TotalStake * ProbA) / (ProbA + ProbB)
  
  const totalImplied = probA + probB;
  const stakeA = (bankroll * probA) / totalImplied;
  const stakeB = (bankroll * probB) / totalImplied;
  
  const returnA = stakeA * decimalA;
  const returnB = stakeB * decimalB;
  const profit = returnA - bankroll;
  
  return { stakeA, stakeB, profit, roi: profit / bankroll };
}
