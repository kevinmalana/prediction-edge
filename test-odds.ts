// test-odds.ts
const API_KEY = process.env.ODDS_API_KEY;
const regions = "au";
const sports = [
    "basketball_nba",
    "americanfootball_nfl",
    "mma_mixed_martial_arts",
    "cricket_international_t20",
    "soccer_epl"
];

async function test() {
    console.log(`Checking Odds API for regions=${regions}...`);
    for (const sport of sports) {
        const url = `https://api.the-odds-api.com/v4/sports/${sport}/odds/?apiKey=${API_KEY}&regions=${regions}&markets=h2h&oddsFormat=decimal`;
        try {
            const res = await fetch(url);
            if (!res.ok) {
                console.error(`❌ ${sport}: Error ${res.status} ${res.statusText}`);
                continue;
            }
            const data = await res.json();
            console.log(`✅ ${sport}: Found ${data.length} events`);
            if (data.length > 0) {
                console.log(`   Sample: ${data[0].home_team} vs ${data[0].away_team} (${data[0].bookmakers.length} bookies)`);
                if (data[0].bookmakers.length > 0) {
                     console.log(`   Sample Bookie: ${data[0].bookmakers[0].title}`);
                }
            }
        } catch (e) {
            console.error(`❌ ${sport}: Exception ${e}`);
        }
    }
}

test();
