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
      key: string; // "h2h"
      outcomes: {
        name: string;
        price: number; // Decimal odds
      }[];
    }[];
  }[];
}

const API_KEY = process.env.ODDS_API_KEY;

export async function fetchSportsbookOdds(sportKey: string): Promise<SportsbookEvent[]> {
  try {
    if (!API_KEY) {
      console.warn("ODDS_API_KEY is not set");
      return [];
    }

    const url = `https://api.the-odds-api.com/v4/sports/${sportKey}/odds/?apiKey=${API_KEY}&regions=au&markets=h2h&oddsFormat=decimal`;
    
    // Explicitly exclude horse racing if somehow requested
    if (sportKey.includes('horse_racing')) {
       console.log('Skipping horse racing per user request');
       return [];
    }
    
    const res = await fetch(url, { next: { revalidate: 60 } }); // Cache for 60s
    if (!res.ok) {
        console.error("Odds API Error:", res.status, res.statusText);
        return [];
    }
    
    return await res.json();
  } catch (e) {
    console.error("Failed to fetch sportsbook odds:", e);
    return [];
  }
}
