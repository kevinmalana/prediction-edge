# PredictionEdge — Handoff for Next LLM

## Current Status
- **Production URL:** https://prediction-edge.vercel.app
- **Framework:** Next.js 16 (App Router)
- **Goal:** Find actionable arbitrage opportunities across:
  1. Prediction markets vs prediction markets
  2. Sportsbook vs sportsbook (AU bookies)
  3. Fallback listings when no arb exists (never show empty UI)

---

## Data Sources Connected
### Prediction Markets
- **Polymarket** (`lib/polymarket.ts`)
- **Manifold** (`lib/manifold.ts`)
- **Kalshi** (`lib/kalshi.ts`, endpoint migrated to `api.elections.kalshi.com`)

### Sportsbooks
- **The Odds API** (`lib/odds-api.ts`)
- Region locked to **AU only**: `regions=au`
- Horse racing explicitly blocked.

---

## Core Algorithm (Current)
Main pipeline is in `lib/api.ts`.

### 1) Normalize prediction contracts
`toPredictionContracts(...)` converts Poly/Manifold/Kalshi into a unified contract shape:
- `question`, `yesProb`, `noProb`, `url`, `category`, `startTime`.

### 2) Prediction-vs-Prediction arb
`buildPredictionVsPredictionArbs(...)`
- Clusters similar questions using token-overlap similarity (`>= 0.55`).
- Picks:
  - best YES leg (lowest implied prob)
  - best NO leg (lowest implied prob)
- Raw arb when `yesProb + noProb < 1`.
- Applies **Phase B friction model**:
  - mismatch penalty from similarity score
  - fee/slippage haircut
  - computes **netRoi**.
- Filters out non-positive netRoi.
- Adds grade in category (`Grade A/B/C`) and net % in labels.

### 3) Sportsbook-vs-Sportsbook arb
`buildSportsbookArbs(...)`
- For each event, finds best home and away prices across bookies.
- Arb when `bestHomeProb + bestAwayProb < 1`.
- Applies friction model + same-bookie penalty.
- Filters non-positive netRoi.

### 4) Fallback listings (if no arb)
`buildListings(...)`
- Returns AU sportsbook listings with:
  - sideA: "Polymarket market not currently available" (N/A odds)
  - sideB: best available bookie odds
- Ensures tabs don’t look broken/empty.

---

## UI Behavior
### Odds format
- UI uses **decimal odds (AU style)**, not US +/− odds.
- N/A shown when a leg is unavailable (instead of fake `+100`).

### Links
- "Visit Market" now maps to bookmaker-specific domains via `getBookmakerUrl(...)`:
  - Sportsbet, TAB, Ladbrokes, Neds, PointsBet, Bet365, Unibet, **Betfair**, etc.
- Unknown bookies fallback to `https://www.odds.com.au`.

### Key files
- `app/page.tsx` — shell, tabs, listing display
- `components/arb-table.tsx` — main rows/table
- `components/calculator.tsx` — detail modal + links

---

## Environment / Secrets
### Required env vars
- `ODDS_API_KEY` (The Odds API)
- `VERCEL_TOKEN` (deploy)

### Local secrets used
- `/root/.openclaw/secrets/deployment.env` (VERCEL_TOKEN)
- `/root/.openclaw/secrets/odds-api.env` (ODDS_API_KEY saved locally)

---

## Deploy / Build Commands
From `/root/.openclaw/workspace/prediction-edge`:

```bash
npm run build
source /root/.openclaw/secrets/deployment.env && vercel --prod --yes --token=$VERCEL_TOKEN
```

---

## Known Limitations
1. **Entity resolution is still heuristic**
   - Matching across prediction platforms uses token overlap, not semantic embeddings.
2. **3-leg graph not fully implemented yet**
   - Current Phase B includes net ROI + grading, but full combinatorial 3-leg execution planner is still pending.
3. **Fees/settlement normalization still simplified**
   - Friction is modeled as penalties, not venue-specific exact fee schedules.

---

## Recommended Next Steps
1. Implement true **3-leg arb graph** (Prediction YES + Prediction NO + Sportsbook hedge).
2. Add explicit venue-specific fee model and settlement compatibility checks.
3. Add confidence badges directly in table (not only in category text).
4. Add explainability panel: why this was scored A/B/C.

---

## Operational Notes
- If user reports "empty", first test API directly:
  - `curl -s https://prediction-edge.vercel.app/api/arbs`
- If it returns only debug/listings, matching logic is weak; if empty array, likely env/API issue.
- AU-only sportsbook mode is intentional per user request.

---

If you are the next LLM: start from `lib/api.ts`, then verify `/api/arbs` output, then validate UI rendering in `components/arb-table.tsx`.
