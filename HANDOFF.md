<!-- MACHINE-READABLE STATE — Parse this JSON block first -->
```json
{
  "project": "PredictionEdge",
  "version": "2.3",
  "production_url": "https://prediction-edge.vercel.app",
  "github_repo": "https://github.com/kevinmalana/prediction-edge",
  "framework": "Next.js 16, React 19, TypeScript, Tailwind",
  "vps_workspace": "/root/.openclaw/workspace/prediction-edge/",
  "last_deploy": "2026-05-14",
  "supabase_url": "https://nqnhazdbpsuvyaqmszks.supabase.co",
  "supabase_tables": ["missed_arbs", "agent_memory"],
  "platforms": {
    "Polymarket": { "status": "online", "file": "lib/polymarket.ts", "markets": "~200 events via gamma-api.polymarket.com" },
    "Kalshi": { "status": "online", "file": "lib/kalshi.ts", "markets": "~27 via events-first fetch from api.elections.kalshi.com" },
    "Odds API": { "status": "online", "file": "lib/odds-api.ts", "markets": "~191 AU events, 11 bookmakers each" },
    "Betfair": { "status": "not_configured", "file": "lib/api.ts (inlined)", "needs": "BETFAIR_APP_KEY + BETFAIR_SESSION_TOKEN" }
  },
  "api_endpoints": {
    "GET /api/arbs": "Live arbs + updates missed arb tracker",
    "GET /api/arbs?type=missed": "Missed arbs from Supabase",
    "GET /api/arbs?type=status": "Platform health",
    "GET /api/arbs?type=latency": "Speed Edge alerts (Poly vs Kalshi divergence)",
    "GET /api/arbs?alerts=true": "Simplified alerts for bots"
  },
  "key_files": ["lib/api.ts", "lib/kalshi.ts", "lib/polymarket.ts", "lib/odds-api.ts", "app/page.tsx", "components/arb-table.tsx"],
  "deploy": { "command": "npx vercel --prod --yes --token=$VERCEL_TOKEN", "token_path": "/root/.openclaw/secrets/deployment.env" }
}
```

# PredictionEdge — Agent Handoff

## What It Does
Finds arbitrage opportunities across prediction markets (Polymarket, Kalshi) and AU sportsbooks (11 bookmakers via Odds API). Falls back to listings when no arbs exist.

## Architecture
- **Pipeline:** `lib/api.ts` → `fetchArbs()` orchestrates everything
- **Flow:** fetch all sources → normalize → build arbs → sort by ROI → return (or fall back to listings)
- **Arb types:** pred_vs_pred, book_vs_book, betfair_vs_book, bundle (Polymarket multi-outcome), latency (Poly vs Kalshi divergence)
- **Grading:** A ≥ 3% netRoi, B ≥ 1.5%, C = rest

## Current Reality (as of 2026-05-14)
- **AU sportsbook arbs don't exist** — bookies run 7-9% overround on h2h, prices are too tight
- **Prediction-vs-sportsbook arbs don't exist** — Polymarket/Kalshi cover politics/crypto/events, not AU sports matchups
- **Latency arbs (Poly vs Kalshi)** — 0 matches because overlap in market topics is minimal
- **What DOES work:** Polymarket bundle arbs (multi-outcome events where sum < $1), Betfair vs sportsbook (if credentials added)
- The tool is correctly built — the market conditions just don't produce cross-platform arbs right now

## Key Lessons (don't re-learn these)
1. **Kalshi API changed:** `status=active` filter rejected. Must fetch events first, then markets per event. Fields are `yes_bid_dollars`/`yes_ask_dollars` (not `yes_bid`/`yes_ask`). Use `yes_sub_title` for outcome names.
2. **Polymarket:** Use `gamma-api.polymarket.com/events` with pagination. Fetch 4 pages (200 events) minimum.
3. **Manifold = play money.** Exclude from arb pipeline (kept for Markets tab display only).
4. **Odds API:** `regions=au`, `markets=h2h`. 18 sport keys. Returns 11 AU bookmakers per event.
5. **AU h2h margins are 7-9%.** Cross-book arbs won't happen. Need spreads/totals or Betfair for real opportunities.
6. **Git repo:** `github.com/kevinmalana/prediction-edge` (was on `kevinmalanaindia-dev` before, moved 2026-05-14).

## Deploy
```bash
cd /root/.openclaw/workspace/prediction-edge
npm run build
npx vercel --prod --yes --token=$(grep VERCEL_TOKEN /root/.openclaw/secrets/deployment.env | cut -d= -f2)
```

## Env Vars
| Variable | Required | Where |
|---|---|---|
| ODDS_API_KEY | Yes | `/root/.openclaw/secrets/odds-api.env` (also set in Vercel) |
| VERCEL_TOKEN | Yes | `/root/.openclaw/secrets/deployment.env` |
| BETFAIR_APP_KEY | No | Not set — needed for exchange arbs |
| BETFAIR_SESSION_TOKEN | No | Not set — needed for exchange arbs |

## To Actually Find Arbs
The highest-leverage improvements:
1. **Add Betfair exchange** — back at bookie, lay on Betfair. Classic arb. Needs credentials from developer.betfair.com
2. **Add spread/totals markets** — more price variance across bookies than h2h
3. **Cross-reference Polymarket NBA/NFL/World Cup** with sportsbook odds for the same events
4. **In-play odds** — odds shift fast during live games, lags create windows
