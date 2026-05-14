// lib/odds-api.ts — Expanded: AFL, NRL, A-League, more tennis, F1, boxing, rugby

export interface SportsbookEvent {
  id: string;
  sport_key: string;
  sport_title: string;
  commence_time: string;
  home_team: string;
  away_team: string;
  bookmakers: {
    key: string;
    title: string;
    last_update: string;
    markets: {
      key: string;
      outcomes: {
        name: string;
        price: number;
        point?: number; // spread/totals handicap value
      }[];
    }[];
  }[];
}

const API_KEY = process.env.ODDS_API_KEY;

// All AU-relevant sport keys — expanded from 6 to 18
const AU_SPORT_KEYS = [
  // AU-specific (highest priority)
  "aussierules_afl",
  "rugbyleague_nrl",
  "soccer_australia_aleague",
  "rugbyunion_super_rugby",
  // Major international sports
  "basketball_nba",
  "americanfootball_nfl",
  "mma_mixed_martial_arts",
  "boxing_boxing",
  // Cricket
  "cricket_international_t20",
  "cricket_big_bash",
  "cricket_test_match",
  // Tennis (all majors + tour, not just Wimbledon)
  "tennis_atp_australian_open",
  "tennis_atp_french_open",
  "tennis_atp_us_open",
  "tennis_atp_wimbledon",
  // Soccer
  "soccer_epl",
  "soccer_uefa_champs_league",
  // Motorsport
  "motorsport_formula_one",
] as const;

export async function fetchSportsbookOdds(sportKey: string): Promise<SportsbookEvent[]> {
  try {
    if (!API_KEY) {
      console.warn("ODDS_API_KEY is not set");
      return [];
    }

    if (sportKey.includes("horse_racing")) {
      console.log("Skipping horse racing per user request");
      return [];
    }

    const url = `https://api.the-odds-api.com/v4/sports/${sportKey}/odds/?apiKey=${API_KEY}&regions=au&markets=h2h,spreads,totals&oddsFormat=decimal`;
    const res = await fetch(url, { next: { revalidate: 60 } });

    if (!res.ok) {
      // Don't error on 404 — sport may not have active events
      if (res.status !== 404) {
        console.error(`Odds API Error for ${sportKey}:`, res.status, res.statusText);
      }
      return [];
    }

    return await res.json();
  } catch (e) {
    console.error(`Failed to fetch odds for ${sportKey}:`, e);
    return [];
  }
}

// Fetch ALL AU sports in parallel
export async function fetchAllAUSportsOdds(): Promise<SportsbookEvent[]> {
  const results = await Promise.allSettled(
    AU_SPORT_KEYS.map((key) => fetchSportsbookOdds(key))
  );

  const allEvents: SportsbookEvent[] = [];
  for (const result of results) {
    if (result.status === "fulfilled" && Array.isArray(result.value)) {
      allEvents.push(...result.value);
    }
  }

  return allEvents;
}

// Fetch LIVE/in-play odds for top sports
export async function fetchLiveOdds(): Promise<SportsbookEvent[]> {
  const liveSports = ["basketball_nba", "aussierules_afl", "rugbyleague_nrl", "soccer_epl"];

  const results = await Promise.allSettled(
    liveSports.map(async (sportKey) => {
      try {
        if (!API_KEY) return [];
        const url = `https://api.the-odds-api.com/v4/sports/${sportKey}/odds/?apiKey=${API_KEY}&regions=au&markets=h2h&oddsFormat=decimal&dateFormat=iso`;
        const res = await fetch(url, { cache: "no-store" });
        if (!res.ok) return [];
        const events: SportsbookEvent[] = await res.json();
        // Filter to only events that have started (commence_time < now)
        const now = new Date();
        return events.filter((e) => new Date(e.commence_time) < now);
      } catch { return []; }
    })
  );

  const allLive: SportsbookEvent[] = [];
  for (const result of results) {
    if (result.status === "fulfilled" && Array.isArray(result.value)) {
      allLive.push(...result.value);
    }
  }

  return allLive;
}

export { AU_SPORT_KEYS };
