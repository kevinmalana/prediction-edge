import { ArbOpportunity } from "./types";
import { fetchPolymarketData, fetchPolymarketBundleOpportunities, PolymarketContract } from "./polymarket";
import { fetchAllAUSportsOdds, fetchLiveOdds, SportsbookEvent } from "./odds-api";
import { fetchKalshiMarkets } from "./kalshi";
import { impliedProbToAmerican } from "./utils";

// ─── Supabase Configuration ──────────────────────────────────
// Anon key is public by design — security is enforced by RLS policies
const SUPABASE_URL = "https://nqnhazdbpsuvyaqmszks.supabase.co";
const SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5xbmhhemRicHN1dnlhcW1zemtzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzA5MjIwMjksImV4cCI6MjA4NjQ5ODAyOX0.2zZ6jD8KtgtQWuoThBaV8eXFd0hnr5rf6gxDgc-pLks";

function supabaseHeaders() {
  return {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${SUPABASE_KEY}`,
    "Content-Type": "application/json",
  };
}

async function supabaseInsert(table: string, data: Record<string, any>): Promise<boolean> {
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}`, {
      method: "POST",
      headers: { ...supabaseHeaders(), Prefer: "resolution=merge-duplicates" },
      body: JSON.stringify(data),
    });
    return res.ok;
  } catch { return false; }
}

async function supabaseSelect(table: string, params: string = ""): Promise<any[]> {
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${params}`, {
      headers: supabaseHeaders(),
    });
    if (!res.ok) return [];
    return await res.json();
  } catch { return []; }
}

// ─── Betfair Exchange (inlined) ──────────────────────────────

export interface BetfairRunner {
  selectionId: number;
  runnerName: string;
  lastPriceTraded?: number;
  bestBackPrice: number;
  bestBackSize: number;
  bestLayPrice: number;
  bestLaySize: number;
}

export interface BetfairMarket {
  marketId: string;
  marketName: string;
  eventName: string;
  eventId: string;
  competition: string;
  marketStartTime: string;
  runners: BetfairRunner[];
}

const BF_APP_KEY = process.env.BETFAIR_APP_KEY || "";
const BF_SESSION = process.env.BETFAIR_SESSION_TOKEN || "";
const BF_API = "https://api.betfair.com/exchange/betting/rest/v1.0";

function betfairHeaders() {
  return { "X-Application": BF_APP_KEY, "X-Authentication": BF_SESSION, "Content-Type": "application/json", Accept: "application/json" };
}

async function fetchBetfairMarkets(sportIds: string[] = ["61420"]): Promise<BetfairMarket[]> {
  if (!BF_APP_KEY || !BF_SESSION) return [];
  try {
    const catRes = await fetch(`${BF_API}/listMarketCatalogue/`, {
      method: "POST", headers: betfairHeaders(),
      body: JSON.stringify({ filter: { eventTypeIds: sportIds, marketTypeCodes: ["MATCH_ODDS", "WINNER"], marketCountries: ["AU"], inPlayOnly: false }, maxResults: 50, marketProjection: ["EVENT", "COMPETITION", "RUNNER_DESCRIPTION", "MARKET_START_TIME"] }),
      next: { revalidate: 60 },
    });
    if (!catRes.ok) return [];
    const catalogue = await catRes.json();
    if (!Array.isArray(catalogue) || catalogue.length === 0) return [];
    const marketIds = catalogue.map((m: any) => m.marketId);
    const bookRes = await fetch(`${BF_API}/listMarketBook/`, {
      method: "POST", headers: betfairHeaders(),
      body: JSON.stringify({ marketIds, priceProjection: { priceData: ["EX_BEST_OFFERS"] } }),
      next: { revalidate: 30 },
    });
    if (!bookRes.ok) return [];
    const books = await bookRes.json();
    const bookMap = new Map<string, any>();
    for (const b of books) bookMap.set(b.marketId, b);
    const markets: BetfairMarket[] = [];
    for (const cat of catalogue) {
      const book = bookMap.get(cat.marketId);
      if (!book?.runners) continue;
      const runners: BetfairRunner[] = [];
      for (const runner of book.runners) {
        const cr = cat.runners?.find((r: any) => r.selectionId === runner.selectionId);
        runners.push({ selectionId: runner.selectionId, runnerName: cr?.runnerName || `Runner ${runner.selectionId}`, lastPriceTraded: runner.lastPriceTraded, bestBackPrice: (runner.ex?.availableToBack || [])[0]?.price || 0, bestBackSize: (runner.ex?.availableToBack || [])[0]?.size || 0, bestLayPrice: (runner.ex?.availableToLay || [])[0]?.price || 0, bestLaySize: (runner.ex?.availableToLay || [])[0]?.size || 0 });
      }
      markets.push({ marketId: cat.marketId, marketName: cat.marketName || "Match Odds", eventName: cat.event?.name || "", eventId: cat.event?.id || "", competition: cat.competition?.name || "", marketStartTime: cat.marketStartTime || new Date().toISOString(), runners });
    }
    return markets;
  } catch { return []; }
}

async function fetchAllBetfairAUMarkets(): Promise<BetfairMarket[]> {
  if (!BF_APP_KEY || !BF_SESSION) return [];
  const results = await Promise.allSettled([["61420"], ["1477"], ["4"], ["2"], ["1"]].map((ids) => fetchBetfairMarkets(ids)));
  const all: BetfairMarket[] = [];
  for (const r of results) { if (r.status === "fulfilled") all.push(...r.value); }
  return all;
}

// ─── Types ───────────────────────────────────────────────────

type PredictionContract = {
  id: string;
  source: "Polymarket" | "Kalshi";
  question: string;
  category: string;
  yesProb: number;
  noProb: number;
  url: string;
  startTime: string;
  liquidity: number;
  spread: number;
  realMoney: boolean;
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

// IMPROVED: preserves numbers/dates, penalizes contradictions
function similarity(a: string, b: string): number {
  const normA = normalizeText(a);
  const normB = normalizeText(b);
  const getTokens = (text: string) => text.split(" ").filter((w) => w.length > 2 || /^\d+$/.test(w));
  const tokensA = getTokens(normA);
  const tokensB = getTokens(normB);
  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  if (setA.size === 0 || setB.size === 0) return 0;
  let overlap = 0;
  setA.forEach((w) => { if (setB.has(w)) overlap++; });
  const baseSimilarity = overlap / Math.max(setA.size, setB.size);
  // Contradiction check: different numbers suggest different bets
  const numbersA = tokensA.filter((t) => /^\d+$/.test(t));
  const numbersB = tokensB.filter((t) => /^\d+$/.test(t));
  if (numbersA.length > 0 && numbersB.length > 0) {
    const numSetA = new Set(numbersA);
    const numSetB = new Set(numbersB);
    let numOverlap = 0;
    numSetA.forEach((n) => { if (numSetB.has(n)) numOverlap++; });
    if (numOverlap === 0 && baseSimilarity > 0.4) return baseSimilarity * 0.3;
  }
  return baseSimilarity;
}

// Team/entity alias map for better cross-platform matching
const TEAM_ALIASES: Record<string, string[]> = {
  "lakers": ["los angeles lakers", "la lakers", "lal"],
  "celtics": ["boston celtics", "bos"],
  "warriors": ["golden state warriors", "gsw", "golden state"],
  "bucks": ["milwaukee bucks", "mil"],
  "nuggets": ["denver nuggets", "den"],
  "76ers": ["philadelphia 76ers", "sixers", "phi", "philadelphia"],
  "heat": ["miami heat", "mia"],
  "knicks": ["new york knicks", "nyk", "new york"],
  "suns": ["phoenix suns", "phx", "phoenix"],
  "mavericks": ["dallas mavericks", "dallas", "dal"],
  "thunder": ["oklahoma city thunder", "okc", "oklahoma city"],
  "cavaliers": ["cleveland cavaliers", "cavs", "cle"],
  "pacers": ["indiana pacers", "ind"],
  "timberwolves": ["minnesota timberwolves", "wolves", "min"],
  "clippers": ["la clippers", "los angeles clippers", "lac"],
  "hawks nba": ["atlanta hawks", "atl"],
  "bulls": ["chicago bulls", "chi"],
  "nets": ["brooklyn nets", "bkn"],
  "magic": ["orlando magic", "orl"],
  "raptors": ["toronto raptors", "tor"],
  "wizards": ["washington wizards", "was"],
  "spurs": ["san antonio spurs", "sas", "san antonio"],
  "rockets": ["houston rockets", "hou", "houston"],
  "grizzlies": ["memphis grizzlies", "mem"],
  "pelicans": ["new orleans pelicans", "nop", "new orleans"],
  "pistons": ["detroit pistons", "det"],
  "hornets": ["charlotte hornets", "cha"],
  "trail blazers": ["portland trail blazers", "portland", "por"],
  "kings": ["sacramento kings", "sac"],
  "jazz": ["utah jazz", "uta"],
  // NFL
  "chiefs": ["kansas city chiefs", "kc"],
  "49ers": ["san francisco 49ers", "sf"],
  "eagles": ["philadelphia eagles", "phi"],
  "cowboys": ["dallas cowboys", "dal"],
  "bills": ["buffalo bills", "buf"],
  "ravens": ["baltimore ravens", "bal"],
  "lions nfl": ["detroit lions", "det"],
  "packers": ["green bay packers", "gb"],
  // Soccer
  "real madrid": ["real madrid cf"],
  "barcelona": ["fc barcelona", "barca"],
  "manchester city": ["man city", "mci"],
  "manchester united": ["man utd", "mun"],
  "liverpool": ["liverpool fc", "liv"],
  "arsenal": ["arsenal fc", "ars"],
  "chelsea": ["chelsea fc", "che"],
  "bayern munich": ["bayern", "fcb"],
  // AFL (prefixed to avoid NBA/NFL conflicts)
  "swans": ["sydney swans"],
  "magpies": ["collingwood magpies", "collingwood"],
  "tigers afl": ["richmond tigers", "richmond"],
  "blues afl": ["carlton blues", "carlton"],
  "bombers": ["essendon bombers", "essendon"],
  "cats": ["geelong cats", "geelong"],
  "demons": ["melbourne demons", "melbourne"],
  "hawks afl": ["hawthorn hawks", "hawthorn"],
  "dockers": ["fremantle dockers", "fremantle"],
  "power": ["port adelaide power", "port adelaide"],
  "crows": ["adelaide crows", "adelaide"],
  "kangaroos": ["north melbourne kangaroos", "north melbourne"],
  "suns afl": ["gold coast suns", "gold coast"],
  "giants": ["greater western sydney giants", "gws"],
  "eagles afl": ["west coast eagles", "west coast"],
  "saints": ["st kilda saints", "st kilda"],
  "lions afl": ["brisbane lions", "brisbane"],
  "bulldogs": ["western bulldogs", "footscray"],
};

// Check if two strings reference the same entity using aliases
function entityMatch(a: string, b: string): boolean {
  const normA = normalizeText(a);
  const normB = normalizeText(b);

  // Direct substring match
  if (normA.includes(normB) || normB.includes(normA)) return true;

  // Check aliases
  for (const [key, aliases] of Object.entries(TEAM_ALIASES)) {
    const allForms = [key, ...aliases];
    const aMatch = allForms.some((f) => normA.includes(f));
    const bMatch = allForms.some((f) => normB.includes(f));
    if (aMatch && bMatch) return true;
  }

  return false;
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
  if (key.includes("afl") || title.includes("afl") || title.includes("aussie rules")) return "AFL";
  if (key.includes("nrl") || title.includes("nrl") || title.includes("rugby league")) return "NRL";
  if (key.includes("aleague") || key.includes("a_league")) return "A-League";
  if (key.includes("nba") || title.includes("nba")) return "NBA";
  if (key.includes("nfl") || title.includes("nfl")) return "NFL";
  if (key.includes("mma") || title.includes("mma") || title.includes("ufc")) return "UFC";
  if (key.includes("boxing")) return "Boxing";
  if (key.includes("cricket") || title.includes("cricket")) return "Cricket";
  if (key.includes("tennis") || title.includes("tennis")) return "Tennis";
  if (key.includes("soccer") || title.includes("soccer") || title.includes("epl") || title.includes("champions")) return "Soccer";
  if (key.includes("formula") || title.includes("formula")) return "F1";
  if (key.includes("rugby") && !key.includes("league")) return "Rugby Union";
  return sportTitle || "Sport";
}

// ─── Platform-specific fee models ────────────────────────────

function getPlatformFee(source: string): number {
  switch (source) {
    case "Polymarket": return 0.00;
    case "Kalshi": return 0.01;
    default: return 0.015;
  }
}

// ─── Contract normalization (REAL MONEY ONLY) ────────────────

function toPredictionContracts(poly: any[], kalshi: any[]): PredictionContract[] {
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
        liquidity: e._market?.liquidity || 0,
        spread: e._market?.spread || 0,
        realMoney: true,
      };
    })
    .filter((x) => !!x.question);

  const kalshiContracts: PredictionContract[] = kalshi.map((k: any) => {
    const yes = clampProb(Number(k.yesAsk || k.probability) || 0.5);
    return {
      id: k.id,
      source: "Kalshi" as const,
      question: k.name,
      category: k.category || "Prediction",
      yesProb: yes,
      noProb: clampProb(1 - (k.yesBid || yes)),
      url: k.url,
      startTime: k.startTime || new Date().toISOString(),
      liquidity: 0,
      spread: k.spread || 0,
      realMoney: true,
    };
  });

  return [...polyContracts, ...kalshiContracts];
}

// ─── Grading (thresholds raised) ─────────────────────────────

function gradeFromNetRoi(netRoi: number): "A" | "B" | "C" {
  if (netRoi >= 0.03) return "A";
  if (netRoi >= 0.015) return "B";
  return "C";
}

// ─── Prediction vs Prediction arbs ──────────────────────────

function buildPredictionVsPredictionArbs(contracts: PredictionContract[]): ArbOpportunity[] {
  const opportunities: ArbOpportunity[] = [];
  const used = new Set<string>();

  for (let i = 0; i < contracts.length; i++) {
    const c = contracts[i];
    if (used.has(c.id)) continue;

    const cluster = [c];
    for (let j = i + 1; j < contracts.length; j++) {
      const d = contracts[j];
      if (used.has(d.id)) continue;
      if (d.source === c.source) continue;
      if (similarity(c.question, d.question) >= 0.55) {
        cluster.push(d);
        used.add(d.id);
      }
    }

    if (cluster.length < 2) continue;

    const bestYes = cluster.reduce((a, b) => (a.yesProb < b.yesProb ? a : b));
    const bestNo = cluster.reduce((a, b) => (a.noProb < b.noProb ? a : b));

    if (bestYes.source === bestNo.source) continue;

    const margin = bestYes.yesProb + bestNo.noProb - 1;
    if (margin >= 0) continue;

    const roi = Math.abs(margin) / (bestYes.yesProb + bestNo.noProb);
    const confidence = similarity(bestYes.question, bestNo.question);

    const totalFees = getPlatformFee(bestYes.source) + getPlatformFee(bestNo.source);
    const mismatchPenalty = (1 - confidence) * 0.015;
    const netRoi = Math.max(0, roi - totalFees - mismatchPenalty);

    const grade = gradeFromNetRoi(netRoi);
    if (netRoi <= 0) continue;

    const minLiquidity = Math.min(
      bestYes.source === "Polymarket" ? bestYes.liquidity : Infinity,
      bestNo.source === "Polymarket" ? bestNo.liquidity : Infinity
    );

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
      arbSource: "pred_vs_pred",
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
        source: "polymarket",
        bookmaker: bestNo.source,
      },
      margin: Number(margin.toFixed(4)),
      roi: Number(netRoi.toFixed(4)),
      riskScore: Number((10 - Math.min(9, Math.round(confidence * 10))).toFixed(0)),
      liquidity: minLiquidity === Infinity ? undefined : minLiquidity,
    });
  }

  return opportunities;
}

// ─── Sportsbook vs Sportsbook arbs ──────────────────────────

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
            arbSource: "book_vs_book",
            sideA: {
              id: `home3-${game.id}`,
              label: `${game.home_team} @ ${bestHome.book} · Draw @ ${bestDraw.book}`,
              impliedProb: Number(bestHome.prob.toFixed(3)),
              decimalOdds: bestHome.decimal,
              americanOdds: impliedProbToAmerican(bestHome.prob),
              source: "sportsbook",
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
    const sameBookPenalty = bestHome.book === bestAway.book ? 0.03 : 0;
    const netRoi = Math.max(0, roi - 0.012 - sameBookPenalty);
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
      arbSource: "book_vs_book",
      sideA: {
        id: `home-${game.id}`,
        label: `${game.home_team} @ ${bestHome.book} · Net ${(netRoi * 100).toFixed(2)}%`,
        impliedProb: Number(bestHome.prob.toFixed(3)),
        decimalOdds: bestHome.decimal,
        americanOdds: impliedProbToAmerican(bestHome.prob),
        source: "sportsbook",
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

// ─── Spread Arbs (point handicap across bookies) ───────────

function buildSpreadArbs(games: SportsbookEvent[]): ArbOpportunity[] {
  const opportunities: ArbOpportunity[] = [];

  for (const game of games) {
    const books = game.bookmakers || [];
    if (books.length < 2) continue;

    // Group spreads by point value: { point: { bestHome: {prob, book, price}, bestAway: {prob, book, price} } }
    const spreadMap = new Map<number, { bestHome: { prob: number; book: string; price: number }; bestAway: { prob: number; book: string; price: number } }>();

    for (const b of books) {
      const market = b.markets?.find((m) => m.key === "spreads");
      if (!market) continue;

      const home = market.outcomes.find((o) => normalizeText(o.name) === normalizeText(game.home_team));
      const away = market.outcomes.find((o) => normalizeText(o.name) === normalizeText(game.away_team));

      if (!home?.price || !away?.price) continue;
      const point = home.point || away.point || 0;

      const existing = spreadMap.get(point) || {
        bestHome: { prob: Infinity, book: "", price: 0 },
        bestAway: { prob: Infinity, book: "", price: 0 },
      };

      const homeProb = 1 / home.price;
      const awayProb = 1 / away.price;

      if (homeProb < existing.bestHome.prob) {
        existing.bestHome = { prob: homeProb, book: b.title, price: home.price };
      }
      if (awayProb < existing.bestAway.prob) {
        existing.bestAway = { prob: awayProb, book: b.title, price: away.price };
      }

      spreadMap.set(point, existing);
    }

    for (const [point, data] of spreadMap) {
      if (data.bestHome.price === 0 || data.bestAway.price === 0) continue;
      if (data.bestHome.book === data.bestAway.book) continue;

      const margin = data.bestHome.prob + data.bestAway.prob - 1;
      if (margin >= 0) continue;

      const roi = Math.abs(margin) / (data.bestHome.prob + data.bestAway.prob);
      const netRoi = Math.max(0, roi - 0.012);
      const grade = gradeFromNetRoi(netRoi);
      if (netRoi <= 0) continue;

      const pointStr = point > 0 ? `+${point}` : `${point}`;
      opportunities.push({
        id: `spread-${game.id}-${point}`,
        event: {
          id: `${game.id}-spread-${point}`,
          name: `${game.home_team} vs ${game.away_team}`,
          category: `${sportToCategory(game.sport_key, game.sport_title)} Spread · Grade ${grade}`,
          startTime: game.commence_time || new Date().toISOString(),
          polymarketUrl: getBookmakerUrl(data.bestHome.book),
          sportsbookUrl: getBookmakerUrl(data.bestAway.book),
        },
        type: "points_spread" as const,
        arbSource: "book_vs_book" as const,
        sideA: {
          id: `spread-home-${game.id}-${point}`,
          label: `${game.home_team} ${pointStr} @ ${data.bestHome.book}`,
          impliedProb: Number(data.bestHome.prob.toFixed(3)),
          decimalOdds: data.bestHome.price,
          americanOdds: impliedProbToAmerican(data.bestHome.prob),
          source: "sportsbook" as const,
          bookmaker: data.bestHome.book,
        },
        sideB: {
          id: `spread-away-${game.id}-${point}`,
          label: `${game.away_team} ${point > 0 ? -pointStr : pointStr} @ ${data.bestAway.book}`,
          impliedProb: Number(data.bestAway.prob.toFixed(3)),
          decimalOdds: data.bestAway.price,
          americanOdds: impliedProbToAmerican(data.bestAway.prob),
          source: "sportsbook" as const,
          bookmaker: data.bestAway.book,
        },
        margin: Number(margin.toFixed(4)),
        roi: Number(netRoi.toFixed(4)),
        riskScore: 4,
      });
    }
  }

  return opportunities.sort((a, b) => b.roi - a.roi);
}

// ─── Total Arbs (over/under across bookies) ────────────────

function buildTotalArbs(games: SportsbookEvent[]): ArbOpportunity[] {
  const opportunities: ArbOpportunity[] = [];

  for (const game of games) {
    const books = game.bookmakers || [];
    if (books.length < 2) continue;

    // Group totals by point value: { point: { bestOver: {prob, book, price}, bestUnder: {prob, book, price} } }
    const totalMap = new Map<number, { bestOver: { prob: number; book: string; price: number }; bestUnder: { prob: number; book: string; price: number } }>();

    for (const b of books) {
      const market = b.markets?.find((m) => m.key === "totals");
      if (!market) continue;

      const over = market.outcomes.find((o) => o.name === "Over");
      const under = market.outcomes.find((o) => o.name === "Under");

      if (!over?.price || !under?.price) continue;
      const point = over.point || under.point || 0;

      const existing = totalMap.get(point) || {
        bestOver: { prob: Infinity, book: "", price: 0 },
        bestUnder: { prob: Infinity, book: "", price: 0 },
      };

      const overProb = 1 / over.price;
      const underProb = 1 / under.price;

      if (overProb < existing.bestOver.prob) {
        existing.bestOver = { prob: overProb, book: b.title, price: over.price };
      }
      if (underProb < existing.bestUnder.prob) {
        existing.bestUnder = { prob: underProb, book: b.title, price: under.price };
      }

      totalMap.set(point, existing);
    }

    for (const [point, data] of totalMap) {
      if (data.bestOver.price === 0 || data.bestUnder.price === 0) continue;
      if (data.bestOver.book === data.bestUnder.book) continue;

      const margin = data.bestOver.prob + data.bestUnder.prob - 1;
      if (margin >= 0) continue;

      const roi = Math.abs(margin) / (data.bestOver.prob + data.bestUnder.prob);
      const netRoi = Math.max(0, roi - 0.012);
      const grade = gradeFromNetRoi(netRoi);
      if (netRoi <= 0) continue;

      opportunities.push({
        id: `total-${game.id}-${point}`,
        event: {
          id: `${game.id}-total-${point}`,
          name: `${game.home_team} vs ${game.away_team}`,
          category: `${sportToCategory(game.sport_key, game.sport_title)} O/U · Grade ${grade}`,
          startTime: game.commence_time || new Date().toISOString(),
          polymarketUrl: getBookmakerUrl(data.bestOver.book),
          sportsbookUrl: getBookmakerUrl(data.bestUnder.book),
        },
        type: "total_points" as const,
        arbSource: "book_vs_book" as const,
        sideA: {
          id: `total-over-${game.id}-${point}`,
          label: `Over ${point} @ ${data.bestOver.book}`,
          impliedProb: Number(data.bestOver.prob.toFixed(3)),
          decimalOdds: data.bestOver.price,
          americanOdds: impliedProbToAmerican(data.bestOver.prob),
          source: "sportsbook" as const,
          bookmaker: data.bestOver.book,
        },
        sideB: {
          id: `total-under-${game.id}-${point}`,
          label: `Under ${point} @ ${data.bestUnder.book}`,
          impliedProb: Number(data.bestUnder.prob.toFixed(3)),
          decimalOdds: data.bestUnder.price,
          americanOdds: impliedProbToAmerican(data.bestUnder.prob),
          source: "sportsbook" as const,
          bookmaker: data.bestUnder.book,
        },
        margin: Number(margin.toFixed(4)),
        roi: Number(netRoi.toFixed(4)),
        riskScore: 4,
      });
    }
  }

  return opportunities.sort((a, b) => b.roi - a.roi);
}

// ─── Live/In-Play Arbs ──────────────────────────────────────
// Same logic as h2h arbs but on live (in-play) odds where prices move faster.

function buildLiveArbs(liveGames: SportsbookEvent[]): ArbOpportunity[] {
  // Reuse the same h2h arb logic on live games
  const opportunities: ArbOpportunity[] = [];

  for (const game of liveGames) {
    const books = game.bookmakers || [];
    if (books.length < 2) continue;

    let bestHome = { prob: Infinity, book: "", decimal: 0 };
    let bestAway = { prob: Infinity, book: "", decimal: 0 };

    for (const b of books) {
      const market = b.markets?.find((m) => m.key === "h2h");
      if (!market) continue;

      const home = market.outcomes.find((o) => normalizeText(o.name) === normalizeText(game.home_team));
      const away = market.outcomes.find((o) => normalizeText(o.name) === normalizeText(game.away_team));

      if (home?.price && home.price > 0) {
        const p = 1 / home.price;
        if (p < bestHome.prob) bestHome = { prob: p, book: b.title, decimal: home.price };
      }
      if (away?.price && away.price > 0) {
        const p = 1 / away.price;
        if (p < bestAway.prob) bestAway = { prob: p, book: b.title, decimal: away.price };
      }
    }

    if (!bestHome.decimal || !bestAway.decimal) continue;
    if (bestHome.book === bestAway.book) continue;

    const margin = bestHome.prob + bestAway.prob - 1;
    if (margin >= 0) continue;

    const roi = Math.abs(margin) / (bestHome.prob + bestAway.prob);
    const netRoi = Math.max(0, roi - 0.015); // Higher friction for live (slippage)
    const grade = gradeFromNetRoi(netRoi);
    if (netRoi <= 0) continue;

    opportunities.push({
      id: `live-${game.id}`,
      event: {
        id: `live-${game.id}`,
        name: `${game.home_team} vs ${game.away_team}`,
        category: `${sportToCategory(game.sport_key, game.sport_title)} LIVE · Grade ${grade}`,
        startTime: game.commence_time || new Date().toISOString(),
        polymarketUrl: getBookmakerUrl(bestHome.book),
        sportsbookUrl: getBookmakerUrl(bestAway.book),
      },
      type: "match_winner" as const,
      arbSource: "book_vs_book" as const,
      sideA: {
        id: `live-home-${game.id}`,
        label: `${game.home_team} @ ${bestHome.book} (LIVE)`,
        impliedProb: Number(bestHome.prob.toFixed(3)),
        decimalOdds: bestHome.decimal,
        americanOdds: impliedProbToAmerican(bestHome.prob),
        source: "sportsbook" as const,
        bookmaker: bestHome.book,
      },
      sideB: {
        id: `live-away-${game.id}`,
        label: `${game.away_team} @ ${bestAway.book} (LIVE)`,
        impliedProb: Number(bestAway.prob.toFixed(3)),
        decimalOdds: bestAway.decimal,
        americanOdds: impliedProbToAmerican(bestAway.prob),
        source: "sportsbook" as const,
        bookmaker: bestAway.book,
      },
      margin: Number(margin.toFixed(4)),
      roi: Number(netRoi.toFixed(4)),
      riskScore: 6, // Higher risk for live (odds move fast)
    });
  }

  return opportunities.sort((a, b) => b.roi - a.roi);
}

// ─── NEW: Betfair Exchange vs Sportsbook arbs ───────────────

function buildBetfairVsBookmakerArbs(
  betfairMarkets: BetfairMarket[],
  sportsbookGames: SportsbookEvent[]
): ArbOpportunity[] {
  const opportunities: ArbOpportunity[] = [];

  for (const bfMarket of betfairMarkets) {
    const bfName = normalizeText(bfMarket.eventName);

    for (const game of sportsbookGames) {
      const gameName = normalizeText(`${game.home_team} vs ${game.away_team}`);
      if (similarity(bfName, gameName) < 0.45) continue;

      for (const runner of bfMarket.runners) {
        if (!runner.bestLayPrice || runner.bestLayPrice <= 1) continue;

        const runnerName = normalizeText(runner.runnerName);
        let bestBookPrice = 0;
        let bestBookName = "";

        for (const book of game.bookmakers || []) {
          const market = book.markets?.find((m) => m.key === "h2h");
          if (!market) continue;

          for (const outcome of market.outcomes || []) {
            if (similarity(normalizeText(outcome.name), runnerName) < 0.5) continue;
            if (outcome.price > bestBookPrice) {
              bestBookPrice = outcome.price;
              bestBookName = book.title;
            }
          }
        }

        if (!bestBookPrice || bestBookPrice <= 1) continue;

        const betfairCommission = 0.05;
        const effectiveLayReturn = 1 + (runner.bestLayPrice - 1) * (1 - betfairCommission);
        const backImplied = 1 / bestBookPrice;
        const layImplied = 1 / effectiveLayReturn;
        const totalImplied = backImplied + layImplied;

        if (totalImplied >= 1) continue;

        const roi = (1 - totalImplied) / totalImplied;
        const netRoi = Math.max(0, roi - 0.005);
        if (netRoi <= 0) continue;

        const grade = gradeFromNetRoi(netRoi);

        opportunities.push({
          id: `bf-arb-${bfMarket.marketId}-${runner.selectionId}`,
          event: {
            id: `bf-${bfMarket.marketId}`,
            name: `${bfMarket.eventName} — ${runner.runnerName}`,
            category: `Betfair Arb · Grade ${grade}`,
            startTime: bfMarket.marketStartTime,
            polymarketUrl: getBookmakerUrl(bestBookName),
            sportsbookUrl: "https://www.betfair.com.au",
          },
          type: "betfair_arb",
          arbSource: "betfair_vs_book",
          sideA: {
            id: `back-${runner.selectionId}`,
            label: `BACK ${runner.runnerName} @ ${bestBookName} · Net ${(netRoi * 100).toFixed(2)}%`,
            impliedProb: Number(backImplied.toFixed(3)),
            decimalOdds: bestBookPrice,
            americanOdds: impliedProbToAmerican(backImplied),
            source: "sportsbook",
            bookmaker: bestBookName,
          },
          sideB: {
            id: `lay-${runner.selectionId}`,
            label: `LAY ${runner.runnerName} @ Betfair (${runner.bestLayPrice.toFixed(2)})`,
            impliedProb: Number(layImplied.toFixed(3)),
            decimalOdds: runner.bestLayPrice,
            americanOdds: impliedProbToAmerican(layImplied),
            source: "betfair",
            bookmaker: "Betfair Exchange",
          },
          margin: Number((totalImplied - 1).toFixed(4)),
          roi: Number(netRoi.toFixed(4)),
          riskScore: 3,
          liquidity: runner.bestLaySize,
        });
      }
    }
  }

  return opportunities;
}

// ─── NEW: Bundle arbs (multi-outcome Polymarket) ─────────────

function buildBundleArbs(bundleOpps: any[]): ArbOpportunity[] {
  return bundleOpps.map((bundle) => {
    const grade = gradeFromNetRoi(bundle.bundleRoi);
    const minLiquidity = Math.min(...bundle.outcomes.map((o: any) => o.liquidity));
    const outcomeList = bundle.outcomes.map((o: any) => o.question).slice(0, 3).join(", ");

    return {
      id: `bundle-${bundle.eventId}`,
      event: {
        id: `bundle-${bundle.eventId}`,
        name: bundle.title,
        category: `Bundle Arb · Grade ${grade} · ${bundle.outcomes.length} outcomes`,
        startTime: new Date().toISOString(),
        polymarketUrl: `https://polymarket.com/event/${bundle.slug}`,
        sportsbookUrl: `https://polymarket.com/event/${bundle.slug}`,
      },
      type: "bundle" as const,
      arbSource: "bundle" as const,
      sideA: {
        id: `bundle-buy-${bundle.eventId}`,
        label: `Buy ALL: ${outcomeList}${bundle.outcomes.length > 3 ? "..." : ""}`,
        impliedProb: Number(bundle.totalAskCost.toFixed(3)),
        decimalOdds: Number((1 / bundle.totalAskCost).toFixed(2)),
        americanOdds: 0,
        source: "polymarket" as const,
        bookmaker: "Polymarket",
      },
      sideB: {
        id: `bundle-payout-${bundle.eventId}`,
        label: `Guaranteed $1.00 payout · Cost ${bundle.totalAskCost.toFixed(3)}`,
        impliedProb: 1,
        decimalOdds: 1,
        americanOdds: 0,
        source: "polymarket" as const,
        bookmaker: "Polymarket",
      },
      margin: Number((bundle.totalAskCost - 1).toFixed(4)),
      roi: Number(bundle.bundleRoi.toFixed(4)),
      riskScore: 1,
      liquidity: minLiquidity,
    };
  });
}

// ─── Polymarket vs Sportsbook Edge Finder ─────────────────────
// Compares Polymarket probabilities with AU sportsbook implied probabilities.
// When Polymarket says 60% but best sportsbook implies 48%, that's +EV.

function buildPolyVsSportsbookEdges(
  poly: PolymarketContract[],
  games: SportsbookEvent[]
): ArbOpportunity[] {
  const edges: ArbOpportunity[] = [];

  for (const p of poly) {
    const polyYes = p._market.prices[0];
    if (!polyYes || polyYes < 0.05 || polyYes > 0.95) continue;
    const polyNo = 1 - polyYes;

    // Try to match against sportsbook events
    for (const game of games) {
      const books = game.bookmakers || [];
      if (books.length < 2) continue;

      const homeNorm = normalizeText(game.home_team);
      const awayNorm = normalizeText(game.away_team);
      const eventNorm = normalizeText(game.home_team + " vs " + game.away_team);
      const polyNorm = normalizeText(p.name);

      // Check if Polymarket question mentions the teams
      const homeMatch = polyNorm.includes(homeNorm) && homeNorm.length > 3;
      const awayMatch = polyNorm.includes(awayNorm) && awayNorm.length > 3;
      if (!homeMatch && !awayMatch) continue;

      // Get best sportsbook prices
      let bestHomeProb = Infinity;
      let bestAwayProb = Infinity;
      let bestHomeBook = "";
      let bestAwayBook = "";

      for (const b of books) {
        const market = b.markets?.find((m) => m.key === "h2h");
        if (!market) continue;

        for (const o of market.outcomes) {
          const oNorm = normalizeText(o.name);
          if (oNorm === homeNorm && o.price > 0) {
            const prob = 1 / o.price;
            if (prob < bestHomeProb) {
              bestHomeProb = prob;
              bestHomeBook = b.title;
            }
          }
          if (oNorm === awayNorm && o.price > 0) {
            const prob = 1 / o.price;
            if (prob < bestAwayProb) {
              bestAwayProb = prob;
              bestAwayBook = b.title;
            }
          }
        }
      }

      if (bestHomeProb === Infinity || bestAwayProb === Infinity) continue;

      // Polymarket is binary (YES/NO). Map to sportsbook context.
      // If poly says "Team X wins" at 60%, sportsbook says Team X at 48%,
      // that means Polymarket thinks it's more likely → buy YES on Polymarket.

      // Determine which side Polymarket is pricing
      const homeSim = similarity(p.name, game.home_team + " wins");
      const awaySim = similarity(p.name, game.away_team + " wins");
      const eventSim = similarity(p.name, game.home_team + " vs " + game.away_team);

      // Also check entity matching (team aliases)
      const homeEntity = entityMatch(p.name, game.home_team);
      const awayEntity = entityMatch(p.name, game.away_team);

      let bookProbForPolySide: number;
      let matchedTeam: string;
      let matchedBook: string;

      if (homeSim > 0.3 || homeEntity || (eventSim > 0.25 && polyYes > 0.5)) {
        bookProbForPolySide = bestHomeProb;
        matchedTeam = game.home_team;
        matchedBook = bestHomeBook;
      } else if (awaySim > 0.3 || awayEntity) {
        bookProbForPolySide = bestAwayProb;
        matchedTeam = game.away_team;
        matchedBook = bestAwayBook;
      } else {
        continue;
      }

      // Edge = difference between Polymarket and sportsbook probability
      const edge = polyYes - bookProbForPolySide;
      const absEdge = Math.abs(edge);

      if (absEdge < 0.05) continue; // Need at least 5% divergence

      // Direction: if poly > book, buy YES on poly; if poly < book, buy NO on poly
      const direction = edge > 0 ? "BUY_YES" : "BUY_NO";
      const actionProb = direction === "BUY_YES" ? polyYes : polyNo;
      const actionLabel = direction === "BUY_YES" ? "YES" : "NO";

      // Expected value: edge * confidence factor
      const ev = absEdge * 0.75; // Conservative: 75% of edge is real
      const riskScore = absEdge > 0.15 ? 3 : absEdge > 0.10 ? 5 : 7;
      const grade = absEdge > 0.15 ? "A" : absEdge > 0.10 ? "B" : "C";

      edges.push({
        id: `poly-edge-${p.id}-${game.id}`,
        event: {
          id: `${p.id}-${game.id}`,
          name: p.name,
          category: `${sportToCategory(game.sport_key, game.sport_title)} · Edge ${grade}`,
          startTime: p.startTime || game.commence_time || new Date().toISOString(),
          polymarketUrl: p.polymarketUrl,
          sportsbookUrl: getBookmakerUrl(matchedBook),
        },
        type: "match_winner" as const,
        arbSource: "poly_vs_book" as const,
        sideA: {
          id: `poly-${p.id}`,
          label: `${actionLabel} @ Polymarket · Edge ${(absEdge * 100).toFixed(1)}%`,
          impliedProb: Number(actionProb.toFixed(3)),
          decimalOdds: Number((1 / actionProb).toFixed(2)),
          americanOdds: impliedProbToAmerican(actionProb),
          source: "polymarket" as const,
          bookmaker: "Polymarket",
        },
        sideB: {
          id: `book-${game.id}`,
          label: `${matchedTeam} @ ${matchedBook} (${(bookProbForPolySide * 100).toFixed(0)}%)`,
          impliedProb: Number(bookProbForPolySide.toFixed(3)),
          decimalOdds: Number((1 / bookProbForPolySide).toFixed(2)),
          americanOdds: impliedProbToAmerican(bookProbForPolySide),
          source: "sportsbook" as const,
          bookmaker: matchedBook,
        },
        margin: Number((-absEdge).toFixed(4)),
        roi: Number(ev.toFixed(4)),
        riskScore,
        liquidity: p._market.liquidity,
      });
    }
  }

  return edges.sort((a, b) => b.roi - a.roi);
}

// ─── "Nothing Ever Happens" Scanner ───────────────────────────
// Markets open 60+ days where NO < 30¢. Historical data: these resolve NO 73.5% of the time.
// Buy NO on long-shot YES markets → structural edge from human overconfidence.

function buildNothingEverHappens(poly: PolymarketContract[]): ArbOpportunity[] {
  const now = new Date();
  const neh: ArbOpportunity[] = [];

  for (const p of poly) {
    const yesPrice = p._market.prices[0];
    if (!yesPrice || yesPrice < 0.55 || yesPrice > 0.95) continue;

    // Calculate days until market close
    const endTime = p.endTime ? new Date(p.endTime) : null;
    const startTime = new Date(p.startTime);
    const daysToClose = endTime ? (endTime.getTime() - now.getTime()) / (1000 * 60 * 60 * 24) : 0;

    // Only long-duration markets (60+ days)
    if (daysToClose < 60) continue;

    const noPrice = 1 - yesPrice;
    // NO must be cheap (< 30¢) — meaning YES is > 70¢
    if (noPrice > 0.30) continue;

    // Historical edge: 73.5% resolve NO, but market implies (1 - noPrice) chance of YES
    // EV of buying NO at noPrice: (0.735 * $1) - noPrice
    const nehProb = 0.735;
    const ev = (nehProb * 1.0) - noPrice;
    if (ev < 0.02) continue; // Need at least 2¢ edge

    // Liquidity filter: skip very thin markets
    if (p._market.liquidity < 100) continue;

    const riskScore = noPrice < 0.15 ? 4 : noPrice < 0.22 ? 5 : 6;
    const grade = ev > 0.10 ? "A" : ev > 0.05 ? "B" : "C";

    neh.push({
      id: `neh-${p.id}`,
      event: {
        id: p.id,
        name: p.name,
        category: `Nothing Happens · Grade ${grade}`,
        startTime: p.startTime,
        endTime: p.endTime,
        polymarketUrl: p.polymarketUrl,
        sportsbookUrl: "https://polymarket.com",
      },
      type: "match_winner" as const,
      arbSource: "nothing_happens" as const,
      sideA: {
        id: `neh-no-${p.id}`,
        label: `Buy NO @ ${noPrice.toFixed(2)} · Hist. ${(nehProb * 100).toFixed(0)}% resolve NO`,
        impliedProb: Number(noPrice.toFixed(3)),
        decimalOdds: Number((1 / noPrice).toFixed(2)),
        americanOdds: impliedProbToAmerican(noPrice),
        source: "polymarket" as const,
        bookmaker: "Polymarket",
      },
      sideB: {
        id: `neh-yes-${p.id}`,
        label: `Market YES price: ${yesPrice.toFixed(2)} · ${Math.round(daysToClose)}d to close`,
        impliedProb: Number(yesPrice.toFixed(3)),
        decimalOdds: Number((1 / yesPrice).toFixed(2)),
        americanOdds: impliedProbToAmerican(yesPrice),
        source: "polymarket" as const,
        bookmaker: "Polymarket",
      },
      margin: Number((-ev).toFixed(4)),
      roi: Number(ev.toFixed(4)),
      riskScore,
      liquidity: p._market.liquidity,
    });
  }

  return neh.sort((a, b) => b.roi - a.roi);
}

// ─── Fallback listings ──────────────────────────────────────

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
      type: "match_winner" as const,
      arbSource: "listing" as const,
      sideA: {
        id: `poly-none-${game.id}`,
        label: "Prediction market not currently available",
        impliedProb: 0,
        decimalOdds: 0,
        americanOdds: 0,
        source: "polymarket" as const,
        bookmaker: "PredictionEdge",
      },
      sideB: {
        id: `book-${game.id}`,
        label: `${outcome.name} (Best Available)`,
        impliedProb: implied,
        decimalOdds: outcome.price,
        americanOdds: impliedProbToAmerican(implied),
        source: "sportsbook" as const,
        bookmaker: book.title,
      },
      margin: 0,
      roi: 0,
      riskScore: 2,
    }];
  });
}

// ─── Main pipeline ──────────────────────────────────────────

export async function fetchArbs(): Promise<ArbOpportunity[]> {
  try {
    const [poly, kalshi, allOdds, betfairMarkets, bundleOpps, liveOdds] = await Promise.all([
      fetchPolymarketData(),
      fetchKalshiMarkets(100),
      fetchAllAUSportsOdds(),
      fetchAllBetfairAUMarkets(),
      fetchPolymarketBundleOpportunities(),
      fetchLiveOdds().catch(() => []), // Graceful fail if live not available
    ]);

    const contracts = toPredictionContracts(poly as any[], kalshi as any[]);

    const predPredArbs = buildPredictionVsPredictionArbs(contracts);
    const bookBookArbs = buildSportsbookArbs(allOdds);
    const spreadArbs = buildSpreadArbs(allOdds);
    const totalArbs = buildTotalArbs(allOdds);
    const liveArbs = buildLiveArbs(liveOdds);
    const betfairArbs = buildBetfairVsBookmakerArbs(betfairMarkets, allOdds);
    const bundleArbs = buildBundleArbs(bundleOpps);
    const polyVsBookEdges = buildPolyVsSportsbookEdges(poly as any[], allOdds);
    const nehEdges = buildNothingEverHappens(poly as any[]);

    const merged = [
      ...nehEdges,
      ...polyVsBookEdges,
      ...liveArbs,
      ...bundleArbs,
      ...betfairArbs,
      ...spreadArbs,
      ...totalArbs,
      ...predPredArbs,
      ...bookBookArbs,
    ].sort((a, b) => b.roi - a.roi);

    if (merged.length > 0) return merged;

    const listings = buildListings(allOdds);
    if (listings.length > 0) return listings;

    return [{
      id: "debug-status",
      event: {
        id: "debug",
        name: `Scanning... (Poly:${poly.length}, Kalshi:${kalshi.length}, Betfair:${betfairMarkets.length}, Sports:${allOdds.length})`,
        category: "System",
        startTime: new Date().toISOString(),
        polymarketUrl: "#",
        sportsbookUrl: "#",
      },
      type: "match_winner",
      arbSource: "listing",
      sideA: { id: "a", label: "No arbs found", impliedProb: 0, decimalOdds: 0, americanOdds: 0, source: "polymarket", bookmaker: "System" },
      sideB: { id: "b", label: "Showing market listings instead", impliedProb: 0, decimalOdds: 0, americanOdds: 0, source: "sportsbook", bookmaker: "System" },
      margin: 0,
      roi: 0,
      riskScore: 0,
    }];
  } catch (error) {
    console.error("Error generating arbs:", error);
    return [];
  }
}

// ─── Missed Arbs Tracking ───────────────────────────────────
// Module-level state persists within warm Vercel function instances

export interface MissedArb {
  id: string;
  eventName: string;
  category: string;
  arbSource: string;
  sideALabel: string;
  sideBLabel: string;
  peakRoi: number;
  lastSeenRoi: number;
  missedAt: string;
  firstSeenAt: string;
  durationSeconds: number;
  polyUrl: string;
  bookUrl: string;
}

const arbTracker = new Map<string, { arb: ArbOpportunity; firstSeen: number; lastSeen: number; peakRoi: number }>();
const missedArbsList: MissedArb[] = [];
const MAX_MISSED = 50;
const EXPIRY_MS = 4 * 60 * 60 * 1000;

export function updateArbTracker(currentArbs: ArbOpportunity[]): void {
  const now = Date.now();
  const currentIds = new Set(currentArbs.filter(a => a.roi > 0).map(a => a.id));
  for (const arb of currentArbs) {
    if (arb.roi <= 0) continue;
    const existing = arbTracker.get(arb.id);
    if (existing) {
      existing.lastSeen = now;
      existing.arb = arb;
      existing.peakRoi = Math.max(existing.peakRoi, arb.roi);
    } else {
      arbTracker.set(arb.id, { arb, firstSeen: now, lastSeen: now, peakRoi: arb.roi });
    }
  }
  for (const [id, entry] of arbTracker.entries()) {
    if (!currentIds.has(id)) {
      const dur = Math.round((entry.lastSeen - entry.firstSeen) / 1000);
      const missedId = "missed-" + id;
      if (!missedArbsList.find(m => m.id === missedId)) {
        const missedEntry = {
          id: missedId,
          eventName: entry.arb.event.name,
          category: entry.arb.event.category,
          arbSource: entry.arb.arbSource || "unknown",
          sideALabel: entry.arb.sideA.label,
          sideBLabel: entry.arb.sideB.label,
          peakRoi: entry.peakRoi,
          lastSeenRoi: entry.arb.roi,
          missedAt: new Date().toISOString(),
          firstSeenAt: new Date(entry.firstSeen).toISOString(),
          durationSeconds: dur,
          polyUrl: entry.arb.event.polymarketUrl || "",
          bookUrl: entry.arb.event.sportsbookUrl || "",
        };
        missedArbsList.unshift(missedEntry);
        if (missedArbsList.length > MAX_MISSED) missedArbsList.pop();
        // Persist to Supabase (fire and forget)
        supabaseInsert("missed_arbs", {
          id: missedId,
          event_name: missedEntry.eventName,
          category: missedEntry.category,
          arb_source: missedEntry.arbSource,
          side_a_label: missedEntry.sideALabel,
          side_b_label: missedEntry.sideBLabel,
          peak_roi: missedEntry.peakRoi,
          last_seen_roi: missedEntry.lastSeenRoi,
          first_seen_at: missedEntry.firstSeenAt,
          duration_seconds: missedEntry.durationSeconds,
          poly_url: missedEntry.polyUrl,
          book_url: missedEntry.bookUrl,
        }).catch(() => {});
      }
      arbTracker.delete(id);
    }
  }
  const cutoff = Date.now() - EXPIRY_MS;
  const valid = missedArbsList.filter(m => new Date(m.missedAt).getTime() > cutoff);
  missedArbsList.length = 0;
  missedArbsList.push(...valid);
}

export async function getMissedArbs(): Promise<MissedArb[]> {
  // Read from Supabase — persistent across cold starts
  try {
    const rows = await supabaseSelect("missed_arbs", "order=missed_at.desc&limit=50");
    if (rows.length > 0) {
      return rows.map((r: any) => ({
        id: r.id,
        eventName: r.event_name || "",
        category: r.category || "",
        arbSource: r.arb_source || "unknown",
        sideALabel: r.side_a_label || "",
        sideBLabel: r.side_b_label || "",
        peakRoi: r.peak_roi || 0,
        lastSeenRoi: r.last_seen_roi || 0,
        missedAt: r.missed_at,
        firstSeenAt: r.first_seen_at || r.missed_at,
        durationSeconds: r.duration_seconds || 0,
        polyUrl: r.poly_url || "",
        bookUrl: r.book_url || "",
      }));
    }
  } catch {
    // Fall back to in-memory if Supabase is unreachable
  }
  // Fallback: in-memory list
  const cutoff = Date.now() - EXPIRY_MS;
  const valid = missedArbsList.filter(m => new Date(m.missedAt).getTime() > cutoff);
  return [...valid];
}

export async function getMissedArbsStats(): Promise<{ total: number; trackedActive: number; avgPeakRoi: number }> {
  const missed = await getMissedArbs();
  const avgPeak = missed.length > 0 ? missed.reduce((s, m) => s + m.peakRoi, 0) / missed.length : 0;
  return { total: missed.length, trackedActive: arbTracker.size, avgPeakRoi: avgPeak };
}

// ─── Platform Health Check ───────────────────────────────────

export interface PlatformStatus {
  name: string;
  status: "online" | "offline" | "not_configured";
  markets?: number;
  latencyMs?: number;
}

export async function fetchPlatformStatus(): Promise<PlatformStatus[]> {
  const check = async (name: string, fn: () => Promise<{ ok: boolean; count?: number }>): Promise<PlatformStatus> => {
    const start = Date.now();
    try {
      const result = await fn();
      return { name, status: result.ok ? "online" : "offline", markets: result.count, latencyMs: Date.now() - start };
    } catch {
      return { name, status: "offline", latencyMs: Date.now() - start };
    }
  };

  const oddsKey = process.env.ODDS_API_KEY;
  const bfKey = process.env.BETFAIR_APP_KEY;
  const bfSession = process.env.BETFAIR_SESSION_TOKEN;

  const results = await Promise.allSettled([
    check("Polymarket", async () => {
      const res = await fetch("https://gamma-api.polymarket.com/events?limit=50&active=true&closed=false", { cache: "no-store" });
      const data = await res.json();
      const events = Array.isArray(data) ? data : [];
      const marketCount = events.reduce((s: number, e: any) => s + (e.markets?.length || 0), 0);
      return { ok: res.ok, count: marketCount };
    }),
    check("Kalshi", async () => {
      const res = await fetch("https://api.elections.kalshi.com/trade-api/v2/markets?limit=10", { cache: "no-store" });
      if (!res.ok) return { ok: false };
      const json = await res.json();
      const markets = json?.markets || [];
      const withPrices = markets.filter((m: any) => {
        const bid = m.yes_bid_dollars ?? m.yes_bid;
        const ask = m.yes_ask_dollars ?? m.yes_ask;
        return (Number(bid) > 0 || Number(ask) > 0);
      });
      return { ok: true, count: withPrices.length };
    }),
    oddsKey
      ? check("Odds API", async () => {
          const res = await fetch(`https://api.the-odds-api.com/v4/sports/?apiKey=${oddsKey}`, { cache: "no-store" });
          const data = await res.json();
          return { ok: res.ok, count: Array.isArray(data) ? data.filter((s: any) => s.has_outrights || s.active).length : 0 };
        })
      : Promise.resolve({ name: "Odds API", status: "not_configured" } as PlatformStatus),
    bfKey && bfSession
      ? check("Betfair", async () => {
          const res = await fetch("https://api.betfair.com/exchange/betting/rest/v1.0/listEventTypes/", {
            method: "POST",
            headers: { "X-Application": bfKey, "X-Authentication": bfSession, "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify({ filter: {} }),
            cache: "no-store",
          });
          return { ok: res.ok };
        })
      : Promise.resolve({ name: "Betfair", status: "not_configured" } as PlatformStatus),
  ]);

  return results.map((r) => (r.status === "fulfilled" ? r.value : { name: "Unknown", status: "offline" as const }));
}

// ─── Latency Arbitrage Detection ─────────────────────────────
// Polymarket moves first (crypto degens watch Twitter).
// Kalshi and sportsbooks lag behind. We detect the divergence.

export interface LatencyAlert {
  id: string;
  market: string;
  polyPrice: number;
  kalshiPrice: number;
  divergence: number;
  direction: "BUY_YES" | "BUY_NO";
  expectedProfit: number;
  confidence: "HIGH" | "MEDIUM" | "LOW";
  polyUrl: string;
  kalshiUrl: string;
  matchScore: number;
  detectedAt: string;
  alertText: string;
}

export async function fetchLatencyAlerts(): Promise<LatencyAlert[]> {
  try {
    const [poly, kalshi] = await Promise.all([
      fetchPolymarketData(),
      fetchKalshiMarkets(100),
    ]);

    const alerts: LatencyAlert[] = [];

    for (const p of poly as any[]) {
      const polyYes = Number(p._market?.prices?.[0]) || 0.5;
      if (polyYes < 0.05 || polyYes > 0.95) continue;

      for (const k of kalshi as any[]) {
        const kalshiYes = Number(k.yesAsk || k.probability) || 0.5;
        const sim = similarity(p.name, k.name);
        if (sim < 0.55) continue;

        const divergence = Math.abs(polyYes - kalshiYes);
        if (divergence < 0.05) continue;

        const direction: "BUY_YES" | "BUY_NO" = polyYes > kalshiYes ? "BUY_YES" : "BUY_NO";
        const expectedProfit = divergence * 0.75;

        let confidence: "HIGH" | "MEDIUM" | "LOW" = "LOW";
        if (divergence > 0.15 && sim > 0.7) confidence = "HIGH";
        else if (divergence > 0.08 && sim > 0.6) confidence = "MEDIUM";

        const emoji = confidence === "HIGH" ? "🔴" : confidence === "MEDIUM" ? "🟡" : "🟢";
        const action = direction === "BUY_YES" ? "BUY YES" : "BUY NO";
        const alertText = `${emoji} LATENCY: "${p.name}" — Poly ${(polyYes * 100).toFixed(0)}% vs Kalshi ${(kalshiYes * 100).toFixed(0)}%. ${action} on Kalshi. Divergence: ${(divergence * 100).toFixed(1)}%. Expected: +${(expectedProfit * 100).toFixed(1)}%`;

        alerts.push({
          id: `latency-${p.id}-${k.id}`,
          market: p.name,
          polyPrice: polyYes,
          kalshiPrice: kalshiYes,
          divergence,
          direction,
          expectedProfit,
          confidence,
          polyUrl: p.polymarketUrl || "https://polymarket.com",
          kalshiUrl: k.url || "https://kalshi.com",
          matchScore: sim,
          detectedAt: new Date().toISOString(),
          alertText,
        });
      }
    }

    return alerts.sort((a, b) => b.divergence - a.divergence);
  } catch (error) {
    console.error("Latency detection error:", error);
    return [];
  }
}
