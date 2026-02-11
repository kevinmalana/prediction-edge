import { ArbOpportunity } from "./types";
import { fetchPolymarketData } from "./polymarket";
import { fetchSportsbookOdds, SportsbookEvent } from "./odds-api";
import { fetchManifoldMarkets } from "./manifold";
import { fetchKalshiMarkets } from "./kalshi";
import { impliedProbToAmerican } from "./utils";

type PredictionContract = {
  id: string;
  source: "Polymarket" | "Manifold" | "Kalshi";
  question: string;
  category: string;
  yesProb: number;
  noProb: number;
  url: string;
  startTime: string;
};

function clampProb(p: number): number {
  return Math.max(0.01, Math.min(0.99, p));
}

function normalizeText(text: string): string {
  return (text || "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function similarity(a: string, b: string): number {
  const as = new Set(normalizeText(a).split(" ").filter((w) => w.length > 3));
  const bs = new Set(normalizeText(b).split(" ").filter((w) => w.length > 3));
  if (as.size === 0 || bs.size === 0) return 0;
  let inter = 0;
  as.forEach((w) => {
    if (bs.has(w)) inter++;
  });
  return inter / Math.max(as.size, bs.size);
}

function getBookmakerUrl(bookmaker?: string): string {
  const b = (bookmaker || "").toLowerCase();
  if (b.includes("sportsbet")) return "https://www.sportsbet.com.au";
  if (b.includes("tab")) return "https://www.tab.com.au";
  if (b.includes("ladbrokes")) return "https://www.ladbrokes.com.au";
  if (b.includes("neds")) return "https://www.neds.com.au";
  if (b.includes("pointsbet")) return "https://pointsbet.com.au";
  if (b.includes("betr")) return "https://www.betr.com.au";
  if (b.includes("bet365")) return "https://www.bet365.com.au";
  if (b.includes("unibet")) return "https://www.unibet.com.au";
  if (b.includes("betfair")) return "https://www.betfair.com.au";
  return "https://www.odds.com.au";
}

function sportToCategory(sportKey: string, sportTitle: string): string {
  const key = (sportKey || "").toLowerCase();
  const title = (sportTitle || "").toLowerCase();
  if (key.includes("nba") || title.includes("nba")) return "NBA";
  if (key.includes("nfl") || title.includes("nfl")) return "NFL";
  if (key.includes("mma") || title.includes("mma") || title.includes("ufc")) return "UFC";
  if (key.includes("cricket") || title.includes("cricket")) return "Cricket";
  if (key.includes("tennis") || title.includes("tennis")) return "Tennis";
  if (key.includes("soccer") || title.includes("soccer") || title.includes("epl")) return "Soccer";
  return sportTitle || "Sport";
}

function toPredictionContracts(poly: any[], manifold: any[], kalshi: any[]): PredictionContract[] {
  const polyContracts: PredictionContract[] = poly
    .map((e) => {
      const yes = clampProb(Number(e?._market?.prices?.[0]) || 0.5);
      return {
        id: `poly-${e.id}`,
        source: "Polymarket" as const,
        question: e.name,
        category: e.category || "Prediction",
        yesProb: yes,
        noProb: clampProb(1 - yes),
        url: e.polymarketUrl || "https://polymarket.com",
        startTime: e.startTime || new Date().toISOString(),
      };
    })
    .filter((x) => !!x.question);

  const manifoldContracts: PredictionContract[] = manifold.map((m: any) => {
    const yes = clampProb(Number(m.probability) || 0.5);
    return {
      id: m.id,
      source: "Manifold" as const,
      question: m.name,
      category: m.category || "Prediction",
      yesProb: yes,
      noProb: clampProb(1 - yes),
      url: m.url,
      startTime: m.startTime || new Date().toISOString(),
    };
  });

  const kalshiContracts: PredictionContract[] = kalshi.map((k: any) => {
    const yes = clampProb(Number(k.probability) || 0.5);
    return {
      id: k.id,
      source: "Kalshi" as const,
      question: k.name,
      category: k.category || "Prediction",
      yesProb: yes,
      noProb: clampProb(1 - yes),
      url: k.url,
      startTime: k.startTime || new Date().toISOString(),
    };
  });

  return [...polyContracts, ...manifoldContracts, ...kalshiContracts];
}

function gradeFromNetRoi(netRoi: number): "A" | "B" | "C" {
  if (netRoi >= 0.02) return "A";
  if (netRoi >= 0.008) return "B";
  return "C";
}

function buildPredictionVsPredictionArbs(contracts: PredictionContract[]): ArbOpportunity[] {
  const opportunities: ArbOpportunity[] = [];

  // naive clustering by token overlap
  const used = new Set<string>();
  for (let i = 0; i < contracts.length; i++) {
    const c = contracts[i];
    if (used.has(c.id)) continue;

    const cluster = [c];
    for (let j = i + 1; j < contracts.length; j++) {
      const d = contracts[j];
      if (similarity(c.question, d.question) >= 0.55) {
        cluster.push(d);
        used.add(d.id);
      }
    }

    if (cluster.length < 2) continue;

    const bestYes = cluster.reduce((a, b) => (a.yesProb < b.yesProb ? a : b));
    const bestNo = cluster.reduce((a, b) => (a.noProb < b.noProb ? a : b));

    const margin = bestYes.yesProb + bestNo.noProb - 1;
    if (margin >= 0) continue; // no arb

    const roi = Math.abs(margin) / (bestYes.yesProb + bestNo.noProb);
    const confidence = similarity(bestYes.question, bestNo.question);
    const netRoi = Math.max(0, roi - 0.018 - (1 - confidence) * 0.01); // fees/slippage + mismatch penalty
    const grade = gradeFromNetRoi(netRoi);
    if (netRoi <= 0) continue;

    opportunities.push({
      id: `pred-arb-${c.id}`,
      event: {
        id: c.id,
        name: c.question,
        category: `${c.category || "Prediction"} · Grade ${grade}`,
        startTime: c.startTime,
        polymarketUrl: bestYes.url,
        sportsbookUrl: bestNo.url,
      },
      type: "match_winner",
      sideA: {
        id: `yes-${bestYes.id}`,
        label: `YES @ ${bestYes.source} · Net ${(netRoi * 100).toFixed(2)}%`,
        impliedProb: bestYes.yesProb,
        decimalOdds: Number((1 / bestYes.yesProb).toFixed(2)),
        americanOdds: impliedProbToAmerican(bestYes.yesProb),
        source: "polymarket",
        bookmaker: bestYes.source,
      },
      sideB: {
        id: `no-${bestNo.id}`,
        label: `NO @ ${bestNo.source}`,
        impliedProb: bestNo.noProb,
        decimalOdds: Number((1 / bestNo.noProb).toFixed(2)),
        americanOdds: impliedProbToAmerican(bestNo.noProb),
        source: "sportsbook",
        bookmaker: bestNo.source,
      },
      margin: Number(margin.toFixed(4)),
      roi: Number(netRoi.toFixed(4)),
      riskScore: Number((10 - Math.min(9, Math.round(confidence * 10))).toFixed(0)),
    });
  }

  return opportunities;
}

function getBestSportsbookHedgeForQuestion(question: string, games: SportsbookEvent[]) {
  const q = normalizeText(question);
  let best: {
    game: SportsbookEvent;
    bookmaker: string;
    selection: string;
    decimal: number;
    impliedProb: number;
  } | null = null;

  for (const game of games) {
    const gameName = `${game.home_team} vs ${game.away_team}`;
    const score = similarity(q, normalizeText(gameName));
    if (score < 0.35) continue;

    for (const b of game.bookmakers || []) {
      const market = b.markets?.find((m) => m.key === "h2h");
      if (!market) continue;

      // Skip 3-way markets (soccer draw/tie) until dedicated 3-outcome arb math is implemented
      const hasDraw = (market.outcomes || []).some((o) => {
        const n = normalizeText(o.name);
        return n === "draw" || n === "tie";
      });
      if (hasDraw) continue;

      for (const outcome of market.outcomes || []) {
        if (!outcome.price) continue;
        const p = 1 / outcome.price;
        if (!best || p < best.impliedProb) {
          best = {
            game,
            bookmaker: b.title,
            selection: outcome.name,
            decimal: outcome.price,
            impliedProb: p,
          };
        }
      }
    }
  }

  return best;
}

function buildThreeLegArbs(contracts: PredictionContract[], games: SportsbookEvent[]): ArbOpportunity[] {
  const opportunities: ArbOpportunity[] = [];

  const used = new Set<string>();
  for (let i = 0; i < contracts.length; i++) {
    const c = contracts[i];
    if (used.has(c.id)) continue;

    const cluster = [c];
    for (let j = i + 1; j < contracts.length; j++) {
      const d = contracts[j];
      if (similarity(c.question, d.question) >= 0.55) {
        cluster.push(d);
        used.add(d.id);
      }
    }

    if (cluster.length < 2) continue;

    const bestYes = cluster.reduce((a, b) => (a.yesProb < b.yesProb ? a : b));
    const bestNo = cluster.reduce((a, b) => (a.noProb < b.noProb ? a : b));
    const hedge = getBestSportsbookHedgeForQuestion(c.question, games);
    if (!hedge) continue;

    const rawThreeLeg = bestYes.yesProb + bestNo.noProb + hedge.impliedProb - 1;
    if (rawThreeLeg >= 0) continue;

    const roi = Math.abs(rawThreeLeg) / (bestYes.yesProb + bestNo.noProb + hedge.impliedProb);
    const confidence = similarity(bestYes.question, bestNo.question);
    const netRoi = Math.max(0, roi - 0.025 - (1 - confidence) * 0.015); // extra friction for 3-leg
    const grade = gradeFromNetRoi(netRoi);
    if (netRoi <= 0) continue;

    opportunities.push({
      id: `tri-arb-${c.id}`,
      event: {
        id: `tri-${c.id}`,
        name: `${c.question}`,
        category: `Tri-Arb · Grade ${grade}`,
        startTime: c.startTime,
        polymarketUrl: bestYes.url,
        sportsbookUrl: getBookmakerUrl(hedge.bookmaker),
      },
      type: "match_winner",
      sideA: {
        id: `tri-yes-${bestYes.id}`,
        label: `YES @ ${bestYes.source} · Hedge ${hedge.selection} @ ${hedge.bookmaker}`,
        impliedProb: bestYes.yesProb,
        decimalOdds: Number((1 / bestYes.yesProb).toFixed(2)),
        americanOdds: impliedProbToAmerican(bestYes.yesProb),
        source: "polymarket",
        bookmaker: bestYes.source,
      },
      sideB: {
        id: `tri-no-${bestNo.id}`,
        label: `NO @ ${bestNo.source} · Net ${(netRoi * 100).toFixed(2)}%`,
        impliedProb: bestNo.noProb,
        decimalOdds: Number((1 / bestNo.noProb).toFixed(2)),
        americanOdds: impliedProbToAmerican(bestNo.noProb),
        source: "sportsbook",
        bookmaker: bestNo.source,
      },
      margin: Number(rawThreeLeg.toFixed(4)),
      roi: Number(netRoi.toFixed(4)),
      riskScore: 6,
    });
  }

  return opportunities;
}

function buildSportsbookArbs(games: SportsbookEvent[]): ArbOpportunity[] {
  const opportunities: ArbOpportunity[] = [];

  for (const game of games) {
    const books = game.bookmakers || [];
    if (books.length < 2) continue;

    let bestHome = { prob: Infinity, book: "", decimal: 0 };
    let bestAway = { prob: Infinity, book: "", decimal: 0 };
    let bestDraw = { prob: Infinity, book: "", decimal: 0 };
    let hasThreeWayMarket = false;

    for (const b of books) {
      const market = b.markets?.find((m) => m.key === "h2h");
      if (!market) continue;

      const home = market.outcomes.find((o) => normalizeText(o.name) === normalizeText(game.home_team));
      const away = market.outcomes.find((o) => normalizeText(o.name) === normalizeText(game.away_team));
      const draw = market.outcomes.find((o) => {
        const n = normalizeText(o.name);
        return n === "draw" || n === "tie";
      });

      if (draw?.price) {
        hasThreeWayMarket = true;
        const p = 1 / draw.price;
        if (p < bestDraw.prob) bestDraw = { prob: p, book: b.title, decimal: draw.price };
      }

      if (home?.price) {
        const p = 1 / home.price;
        if (p < bestHome.prob) bestHome = { prob: p, book: b.title, decimal: home.price };
      }
      if (away?.price) {
        const p = 1 / away.price;
        if (p < bestAway.prob) bestAway = { prob: p, book: b.title, decimal: away.price };
      }
    }

    // 3-way arb (home/draw/away), mainly soccer
    if (hasThreeWayMarket && bestHome.decimal && bestDraw.decimal && bestAway.decimal) {
      const margin3 = bestHome.prob + bestDraw.prob + bestAway.prob - 1;
      if (margin3 < 0) {
        const roi3 = Math.abs(margin3) / (bestHome.prob + bestDraw.prob + bestAway.prob);
        const netRoi3 = Math.max(0, roi3 - 0.02);
        const grade3 = gradeFromNetRoi(netRoi3);

        if (netRoi3 > 0) {
          opportunities.push({
            id: `book-arb-3way-${game.id}`,
            event: {
              id: `${game.id}-3way`,
              name: `${game.home_team} vs ${game.away_team}`,
              category: `${sportToCategory(game.sport_key, game.sport_title)} 3-Way · Grade ${grade3}`,
              startTime: game.commence_time || new Date().toISOString(),
              polymarketUrl: getBookmakerUrl(bestHome.book),
              sportsbookUrl: getBookmakerUrl(bestAway.book),
            },
            type: "match_winner",
            sideA: {
              id: `home3-${game.id}`,
              label: `${game.home_team} @ ${bestHome.book} · Draw @ ${bestDraw.book}`,
              impliedProb: Number(bestHome.prob.toFixed(3)),
              decimalOdds: bestHome.decimal,
              americanOdds: impliedProbToAmerican(bestHome.prob),
              source: "polymarket",
              bookmaker: bestHome.book,
            },
            sideB: {
              id: `away3-${game.id}`,
              label: `${game.away_team} @ ${bestAway.book} · Net ${(netRoi3 * 100).toFixed(2)}%`,
              impliedProb: Number(bestAway.prob.toFixed(3)),
              decimalOdds: bestAway.decimal,
              americanOdds: impliedProbToAmerican(bestAway.prob),
              source: "sportsbook",
              bookmaker: bestAway.book,
            },
            margin: Number(margin3.toFixed(4)),
            roi: Number(netRoi3.toFixed(4)),
            riskScore: 5,
          });
        }
      }
      continue;
    }

    if (!bestHome.decimal || !bestAway.decimal) continue;

    const margin = bestHome.prob + bestAway.prob - 1;
    if (margin >= 0) continue;

    const roi = Math.abs(margin) / (bestHome.prob + bestAway.prob);
    const sameBookPenalty = bestHome.book === bestAway.book ? 0.02 : 0;
    const netRoi = Math.max(0, roi - 0.012 - sameBookPenalty); // fees/slippage
    const grade = gradeFromNetRoi(netRoi);
    if (netRoi <= 0) continue;

    opportunities.push({
      id: `book-arb-${game.id}`,
      event: {
        id: game.id,
        name: `${game.home_team} vs ${game.away_team}`,
        category: `${sportToCategory(game.sport_key, game.sport_title)} · Grade ${grade}`,
        startTime: game.commence_time || new Date().toISOString(),
        polymarketUrl: getBookmakerUrl(bestHome.book),
        sportsbookUrl: getBookmakerUrl(bestAway.book),
      },
      type: "match_winner",
      sideA: {
        id: `home-${game.id}`,
        label: `${game.home_team} @ ${bestHome.book} · Net ${(netRoi * 100).toFixed(2)}%`,
        impliedProb: Number(bestHome.prob.toFixed(3)),
        decimalOdds: bestHome.decimal,
        americanOdds: impliedProbToAmerican(bestHome.prob),
        source: "polymarket",
        bookmaker: bestHome.book,
      },
      sideB: {
        id: `away-${game.id}`,
        label: `${game.away_team} @ ${bestAway.book}`,
        impliedProb: Number(bestAway.prob.toFixed(3)),
        decimalOdds: bestAway.decimal,
        americanOdds: impliedProbToAmerican(bestAway.prob),
        source: "sportsbook",
        bookmaker: bestAway.book,
      },
      margin: Number(margin.toFixed(4)),
      roi: Number(netRoi.toFixed(4)),
      riskScore: bestHome.book === bestAway.book ? 8 : 4,
    });
  }

  return opportunities;
}

function buildListings(games: SportsbookEvent[]): ArbOpportunity[] {
  return games.slice(0, 40).flatMap((game) => {
    const book = game.bookmakers?.[0];
    const market = book?.markets?.find((m) => m.key === "h2h");
    const outcome = market?.outcomes?.[0];
    if (!book || !outcome?.price) return [];

    const implied = Number((1 / outcome.price).toFixed(3));

    return [{
      id: `listing-${game.id}-${book.key}`,
      event: {
        id: game.id,
        name: `${game.home_team} vs ${game.away_team}`,
        category: sportToCategory(game.sport_key, game.sport_title),
        startTime: game.commence_time || new Date().toISOString(),
        polymarketUrl: "https://polymarket.com",
        sportsbookUrl: getBookmakerUrl(book.title),
      },
      type: "match_winner",
      sideA: {
        id: `poly-none-${game.id}`,
        label: "Polymarket market not currently available",
        impliedProb: 0,
        decimalOdds: 0,
        americanOdds: 0,
        source: "polymarket",
        bookmaker: "PredictionEdge",
      },
      sideB: {
        id: `book-${game.id}`,
        label: `${outcome.name} (Best Available)`,
        impliedProb: implied,
        decimalOdds: outcome.price,
        americanOdds: impliedProbToAmerican(implied),
        source: "sportsbook",
        bookmaker: book.title,
      },
      margin: 0,
      roi: 0,
      riskScore: 2,
    }];
  });
}

export async function fetchArbs(): Promise<ArbOpportunity[]> {
  try {
    const [poly, manifold, kalshi, nba, nfl, mma, cricket, tennis, soccer] = await Promise.all([
      fetchPolymarketData(),
      fetchManifoldMarkets(25),
      fetchKalshiMarkets(25),
      fetchSportsbookOdds("basketball_nba"),
      fetchSportsbookOdds("americanfootball_nfl"),
      fetchSportsbookOdds("mma_mixed_martial_arts"),
      fetchSportsbookOdds("cricket_international_t20"),
      fetchSportsbookOdds("tennis_atp_wimbledon"),
      fetchSportsbookOdds("soccer_epl"),
    ]);

    const allOdds = [
      ...(Array.isArray(nba) ? nba : []),
      ...(Array.isArray(nfl) ? nfl : []),
      ...(Array.isArray(mma) ? mma : []),
      ...(Array.isArray(cricket) ? cricket : []),
      ...(Array.isArray(tennis) ? tennis : []),
      ...(Array.isArray(soccer) ? soccer : []),
    ];

    const contracts = toPredictionContracts(poly as any[], manifold as any[], kalshi as any[]);

    const predPredArbs = buildPredictionVsPredictionArbs(contracts);
    const triLegArbs = buildThreeLegArbs(contracts, allOdds);
    const bookBookArbs = buildSportsbookArbs(allOdds);

    const merged = [...triLegArbs, ...predPredArbs, ...bookBookArbs].sort((a, b) => b.roi - a.roi);
    if (merged.length > 0) return merged;

    const listings = buildListings(allOdds);
    if (listings.length > 0) return listings;

    return [{
      id: "debug-status",
      event: {
        id: "debug",
        name: `No events available (Poly:${poly.length}, Manifold:${manifold.length}, Kalshi:${kalshi.length}, Odds:${allOdds.length})`,
        category: "System",
        startTime: new Date().toISOString(),
        polymarketUrl: "#",
        sportsbookUrl: "#",
      },
      type: "match_winner",
      sideA: {
        id: "a",
        label: "No market data",
        impliedProb: 0,
        decimalOdds: 0,
        americanOdds: 0,
        source: "polymarket",
        bookmaker: "System",
      },
      sideB: {
        id: "b",
        label: "No market data",
        impliedProb: 0,
        decimalOdds: 0,
        americanOdds: 0,
        source: "sportsbook",
        bookmaker: "System",
      },
      margin: 0,
      roi: 0,
      riskScore: 0,
    }];
  } catch (error) {
    console.error("Error generating arbs:", error);
    return [];
  }
}
