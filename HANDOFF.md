<!-- MACHINE-READABLE STATE — Parse this JSON block first for quick context -->
```json
{
  "project": "PredictionEdge",
  "version": "2.2",
  "production_url": "https://prediction-edge.vercel.app",
  "framework": "Next.js 16 App Router, React 19, TypeScript 5, Tailwind 4",
  "deploy_tool": "openclaw_deploy_prediction_edge",
  "vps_workspace": "/root/.openclaw/workspace/prediction-edge/",
  "last_deploy": "2026-02-13",
  "supabase_url": "https://nqnhazdbpsuvyaqmszks.supabase.co",
  "supabase_key_location": "Embedded in lib/api.ts as SUPABASE_KEY",
  "supabase_tables": ["missed_arbs", "agent_memory"],
  "supabase_sql_editor": "https://supabase.com/dashboard/project/nqnhazdbpsuvyaqmszks/sql/new",
  "platforms_connected": ["Polymarket", "Kalshi", "Odds API"],
  "platforms_optional": ["Betfair (needs BETFAIR_APP_KEY + BETFAIR_SESSION_TOKEN)"],
  "api_endpoints": {
    "GET /api/arbs": "Live arbs + updates tracker",
    "GET /api/arbs?type=missed": "Missed arbs from Supabase",
    "GET /api/arbs?type=status": "Platform health",
    "GET /api/arbs?type=latency": "Speed Edge alerts",
    "GET /api/arbs?alerts=true": "Telegram bot alerts"
  },
  "ui_tabs": ["All","Markets","AFL","NRL","NBA","Cricket","Soccer","Tennis","UFC","NFL","Politics","Speed","Missed","News"],
  "key_files": ["lib/api.ts","app/api/arbs/route.ts","app/page.tsx","components/arb-table.tsx","lib/types.ts"],
  "telegram_bot": "James — polls /api/arbs?alerts=true",
  "vps_notes": {
    "read_path": "/root/.openclaw/workspace/prediction-edge/...",
    "write_path": "Same full path (NOT prediction_edge/ shorthand)",
    "deploy": "Times out at 30s, retry to catch result",
    "no_new_files": "Patch tool cannot create files, only modify existing"
  },
  "agent_memory": "SELECT value FROM agent_memory WHERE key = 'latest_context' — use Supabase REST API",
  "resume_checklist": "1) Read this JSON 2) GET /api/arbs?type=status 3) Check agent_memory table 4) Read HANDOFF.md sections as needed"
}
```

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

---

## Claude Findings

### Critical Bugs Fixed (v2 — Feb 2026)

1. **Manifold Markets uses play money (Mana), NOT real money**
   - Confirmed via web search: Sweepcash (their real-money feature) was sunset in March 2025.
   - Manifold is now **excluded from the arb pipeline entirely**. It's kept in `lib/manifold.ts` for the Markets display tab only.
   - `realMoney: false` flag added to all Manifold contracts.

2. **Kalshi midpoint pricing was wrong**
   - Old code used `(yesBid + yesAsk) / 2` — this is NOT an executable price.
   - Fixed to use `yesAsk` (what you'd actually pay to buy YES) and `yesBid` (what you'd receive selling YES).
   - `KalshiContract` now exports `yesBid`, `yesAsk`, `spread` fields.

3. **Only 20 Polymarket markets were being fetched**
   - Increased to 100 via two paginated requests (`fetchGammaPage(0, 50)` + `fetchGammaPage(50, 50)`).

4. **Only 6 sports were being scanned**
   - Expanded from 6 to 18 AU-relevant sport keys including AFL, NRL, A-League, Super Rugby, Boxing, Big Bash, Test Cricket, all tennis majors, Champions League, and F1.
   - New `fetchAllAUSportsOdds()` fetches all 18 in parallel via `Promise.allSettled()`.

---

### New Arb Strategies Added

#### Bundle Arbs (risk-free, Polymarket only)
- **What**: Multi-outcome Polymarket events (3+ markets) where sum of all YES ask prices < $1.00.
- **Why it works**: Buying YES on every outcome guarantees exactly one pays $1.00. If total cost < $1.00, that's risk-free profit.
- **Where**: `fetchPolymarketBundleOpportunities()` in `lib/polymarket.ts`, `buildBundleArbs()` in `lib/api.ts`.
- **Filter**: Minimum liquidity >= $50 per outcome, `totalAskCost < 0.995`.
- **Risk score**: 1 (lowest — it's mathematically guaranteed).

#### Betfair Exchange vs Sportsbook Arbs
- **What**: Back at a sportsbook + Lay on Betfair Exchange. Classic exchange arb.
- **Why it works**: Betfair's back/lay mechanism means you can bet FOR at a bookie and AGAINST on Betfair. If the combined implied probability < 100%, that's an arb.
- **Where**: `buildBetfairVsBookmakerArbs()` in `lib/api.ts`. Betfair API code is **inlined in api.ts** (VPS couldn't create new files).
- **Commission**: 5% Betfair commission factored into `effectiveLayReturn`.
- **Sport IDs**: AFL (61420), NRL (1477), Cricket (4), Tennis (2), Soccer (1).
- **Requires env vars**: `BETFAIR_APP_KEY`, `BETFAIR_SESSION_TOKEN` — returns empty gracefully if not set.

---

### Architecture Changes

#### `lib/types.ts`
- `MarketType` now includes `"bundle"` and `"betfair_arb"`.
- New `ArbSource` type: `"pred_vs_pred" | "book_vs_book" | "betfair_vs_book" | "bundle" | "tri_arb" | "high_prob" | "listing"`.
- `Outcome.source` now includes `"betfair"`.
- `ArbOpportunity` gained: `arbSource`, `liquidity?`, `timeToExpiry?`.

#### `lib/api.ts` (core engine overhaul)
- **Imports**: Removed `fetchManifoldMarkets`, `fetchSportsbookOdds`. Added `fetchPolymarketBundleOpportunities`, `fetchAllAUSportsOdds`, inlined Betfair API.
- **`similarity()`**: Now preserves numbers (even short ones like "2025") and applies 70% penalty when numbers don't match but other tokens overlap > 40%. Prevents matching "Bitcoin $100k" with "Bitcoin $50k".
- **`sportToCategory()`**: Added AFL, NRL, A-League, Boxing, F1, Rugby Union, Champions League.
- **`getPlatformFee()`**: New. Polymarket 0%, Kalshi 1%, sportsbooks 1.5%.
- **`toPredictionContracts()`**: Takes `(poly, kalshi)` only — Manifold removed. Adds `liquidity`, `spread`, `realMoney` fields.
- **`gradeFromNetRoi()`**: Thresholds raised. A >= 3% (was 2%), B >= 1.5% (was 0.8%).
- **`buildPredictionVsPredictionArbs()`**: Now enforces cross-platform (skips same-source pairs). Uses `getPlatformFee()` for accurate fee calculation.
- **Removed**: `getBestSportsbookHedgeForQuestion()` and `buildThreeLegArbs()` — these were unreliable.
- **`buildSportsbookArbs()`**: Added `arbSource: "book_vs_book"`, fixed `source: "sportsbook"` on both sides (was incorrectly "polymarket" on sideA).
- **Pipeline order**: `bundleArbs → betfairArbs → predPredArbs → bookBookArbs`, sorted by ROI descending.

#### `app/page.tsx`
- **Auto-refresh**: Every 30 seconds via `setInterval` + `useCallback`. Manual refresh button with spinning `RefreshCw` icon.
- **4 stat cards** (was 3): Total Opportunities, Best ROI, Bundle Arbs, Betfair Arbs.
- **New category tabs**: AFL, NRL, Soccer, Cricket added.
- **Loading state**: "Scanning 18 sports across 6 platforms... Polymarket · Kalshi · Betfair · AU Sportsbooks".
- **v2 badge** next to logo.

#### `components/arb-table.tsx`
- **Arb type badges**: `getArbTypeBadge()` maps arbSource → colored badge (BUNDLE purple, BETFAIR orange, PRED blue, BOOK green, LISTING gray).
- **Liquidity indicator**: Shows `$XK liq` when available.
- **Animation delay**: Reduced from 0.05 to 0.03 per row.

---

### New Environment Variables

| Variable | Required | Purpose |
|---|---|---|
| `ODDS_API_KEY` | Yes | The Odds API (already set) |
| `VERCEL_TOKEN` | Yes | Deploy (already set) |
| `BETFAIR_APP_KEY` | No | Betfair Exchange API — register at developer.betfair.com |
| `BETFAIR_SESSION_TOKEN` | No | Betfair session — returns empty if not set |

---

### Review Focus

- [ ] **Verify arb output**: `curl -s https://prediction-edge.vercel.app/api/arbs | jq '.[0:3]'` — should see `arbSource` field on every result.
- [ ] **Bundle arb accuracy**: Check that `totalAskCost` values are realistic (should be < 1.0 but > 0.5 typically). Very low values may indicate stale prices.
- [ ] **Kalshi bid/ask**: Verify Kalshi probabilities now differ from old midpoint values. Compare `yesAsk` vs `yesBid` spread.
- [ ] **Similarity false positives**: Watch for mismatched arbs where questions look similar but are about different thresholds (e.g., "Bitcoin $100k by June" vs "Bitcoin $50k by Dec").
- [ ] **Betfair integration**: Once credentials are set, verify `fetchAllBetfairAUMarkets()` returns non-empty. Test with AFL events first (sport ID 61420).
- [ ] **3-way soccer arbs**: `buildSportsbookArbs` now handles 3-way (home/draw/away) markets. Verify these appear for EPL/Champions League games.
- [ ] **Calculator component**: Not updated yet — may need tweaks for bundle arbs where both sides point to the same Polymarket URL.

---

### Latency Arbitrage (Speed Edge tab — v2.1)

**Concept**: Polymarket reacts to news in seconds (crypto degens on Twitter). Kalshi is slower. The divergence between them = opportunity window.

**How it works**:
1. `fetchLatencyAlerts()` in `lib/api.ts` fetches both Polymarket and Kalshi prices
2. Matches similar markets using `similarity()` (same matching engine as arbs)
3. Flags any pair with >5% price divergence
4. Returns direction (BUY_YES or BUY_NO on Kalshi), expected profit (75% convergence assumption), and confidence (HIGH/MEDIUM/LOW)

**API endpoints**:
- `GET /api/arbs?type=latency` — full latency alert data for the Speed Edge tab
- `GET /api/arbs?alerts=true` — simplified format for Telegram/WhatsApp bots (only MEDIUM+ urgency, pre-formatted `text` field ready to forward)
- `GET /api/arbs?type=status` — platform health check (online/offline/not_configured + latency ms)

**UI**: "Speed Edge" tab shows color-coded alert cards with divergence bars, direct links to both Kalshi and Polymarket, and auto-refreshes every 30s.

**For the Telegram bot (James)**: Poll `https://prediction-edge.vercel.app/api/arbs?alerts=true` every 30-60s. Forward the `text` field when array is non-empty. Each item includes `urgency`, `divergence`, `polyUrl`, `kalshiUrl`.

**Risk**: Latency arb is directional (not risk-free). Polymarket can move on false rumours and snap back. The confidence filter and 75% convergence haircut account for this partially, but the user should understand this is informed speculation, not guaranteed profit.

---

### Platform Health Dashboard (v2.1)

- `fetchPlatformStatus()` in `lib/api.ts` pings each platform with minimal requests
- Shows status bar on the main page: green dot = online, yellow = not configured, red = offline
- Displays response latency in ms
- Empty state now shows "Scanner is running — no arbs right now" with scan coverage stats instead of a confusing blank screen

---

### Missed Arbs Feature (v2.2) — Supabase-Backed

**Purpose**: Track arbitrage opportunities that appeared and then disappeared before the user could act. Shows the frequency, size, and duration of real opportunities over time.

**Database**: Supabase (PostgreSQL)
- **Project URL**: `https://nqnhazdbpsuvyaqmszks.supabase.co`
- **Table**: `missed_arbs` in the `public` schema
- **Auth**: Anon key (public by design, security via RLS policy `Allow all access`)
- **Anon Key**: Embedded directly in `lib/api.ts` as `SUPABASE_KEY` constant — this is the standard Supabase pattern for anon keys

**Schema** (`missed_arbs` table):
```sql
id              TEXT PRIMARY KEY       -- "missed-{original_arb_id}"
event_name      TEXT NOT NULL          -- market/event name
category        TEXT                   -- sport or arb category
arb_source      TEXT                   -- bundle | pred_vs_pred | book_vs_book | betfair_vs_book
side_a_label    TEXT                   -- buy side label
side_b_label    TEXT                   -- sell/hedge side label
peak_roi        DOUBLE PRECISION       -- highest ROI seen while arb was live
last_seen_roi   DOUBLE PRECISION       -- ROI at the moment it disappeared
missed_at       TIMESTAMPTZ            -- when the arb vanished (auto-set to NOW())
first_seen_at   TIMESTAMPTZ            -- when the arb was first detected
duration_seconds INTEGER DEFAULT 0     -- how long the arb was visible
poly_url        TEXT                   -- link to Polymarket/buy side
book_url        TEXT                   -- link to sportsbook/sell side
```
Index: `idx_missed_arbs_missed_at` on `missed_at DESC` for fast queries.

**How it works** (server-side, `lib/api.ts`):
1. Module-level `arbTracker` Map keeps track of all arbs with positive ROI across scan cycles
2. On each scan (`updateArbTracker(currentArbs)` called from the default `/api/arbs` handler), it compares current arbs to tracked ones
3. If a tracked arb is no longer in the current scan → it's "missed"
4. Missed arbs are written to Supabase via REST API (fire-and-forget, non-blocking)
5. Also kept in an in-memory `missedArbsList` as fallback if Supabase is unreachable
6. `getMissedArbs()` reads from Supabase first, falls back to in-memory

**Key functions** (all in `lib/api.ts`):
- `supabaseInsert(table, data)` — generic Supabase REST API insert with `resolution=merge-duplicates`
- `supabaseSelect(table, params)` — generic Supabase REST API select
- `updateArbTracker(currentArbs)` — called every scan cycle, detects disappeared arbs, persists to Supabase
- `getMissedArbs()` — async, reads from Supabase (limit 50, ordered by missed_at DESC), falls back to in-memory
- `getMissedArbsStats()` — async, returns `{ total, trackedActive, avgPeakRoi }`

**API endpoint**:
- `GET /api/arbs?type=missed` — returns array of missed arbs from Supabase

**UI** (Missed tab in `app/page.tsx`):
- Tab labeled "Missed" with Clock icon, between Speed Edge and News
- Summary stats row: total missed, best peak ROI, avg peak ROI
- Each missed arb card shows:
  - Arb type badge (BUNDLE/BETFAIR/PRED/BOOK) with color coding
  - Time since missed (red < 10min, amber < 1hr, gray older)
  - Duration visible (e.g., "Visible for 45s" or "Visible for 3m")
  - Peak ROI and last seen ROI
  - Both leg labels
- Empty state explains how the tracker works
- Auto-refreshes every 30s when tab is active

**Data persistence**: Unlike the in-memory tracker that resets on cold starts, Supabase data is permanent. The missed arbs table will accumulate history over weeks/months, enabling trend analysis like:
- `SELECT COUNT(*), DATE(missed_at) FROM missed_arbs GROUP BY DATE(missed_at)` — arbs per day
- `SELECT arb_source, AVG(peak_roi), AVG(duration_seconds) FROM missed_arbs GROUP BY arb_source` — avg ROI and duration by type
- `SELECT * FROM missed_arbs WHERE peak_roi > 0.05 ORDER BY missed_at DESC` — high-value missed opportunities

**For James (Telegram bot)**: Can query Supabase directly for alerts about missed high-value arbs, or poll `/api/arbs?type=missed` for the latest missed opportunities.

---

### Supabase Configuration

The Supabase REST API is used directly via `fetch()` — no `@supabase/supabase-js` dependency needed. Helper functions `supabaseInsert()` and `supabaseSelect()` are at the top of `lib/api.ts`.

**Connection details** (embedded in `lib/api.ts`):
```
URL:  https://nqnhazdbpsuvyaqmszks.supabase.co
Key:  eyJhbG... (anon key — see code)
```

**RLS Policy**: `Allow all access` — permits read/write from anon key. This is intentional since the table only stores non-sensitive arb opportunity data.

**To add new tables**: Run SQL in the [Supabase SQL Editor](https://supabase.com/dashboard/project/nqnhazdbpsuvyaqmszks/sql/new). Remember to add an RLS policy for anon access if needed.

---

### All API Endpoints (v2.2)

| Endpoint | Purpose |
|---|---|
| `GET /api/arbs` | Default: returns live arb opportunities + updates missed arb tracker |
| `GET /api/arbs?type=missed` | Returns missed arbs from Supabase (last 50, newest first) |
| `GET /api/arbs?type=status` | Platform health check (Polymarket, Kalshi, Odds API, Betfair) |
| `GET /api/arbs?type=latency` | Latency alerts for Speed Edge tab |
| `GET /api/arbs?alerts=true` | Simplified latency alerts for Telegram/WhatsApp (MEDIUM+ only) |
| `GET /api/markets` | Prediction market listings |
| `GET /api/news` | Sports news feed |

---

### Updated Environment Variables (v2.2)

| Variable | Required | Purpose |
|---|---|---|
| `ODDS_API_KEY` | Yes | The Odds API (already set in Vercel) |
| `VERCEL_TOKEN` | Yes | Deploy (already set in `/root/.openclaw/secrets/deployment.env`) |
| `BETFAIR_APP_KEY` | No | Betfair Exchange API — register at developer.betfair.com |
| `BETFAIR_SESSION_TOKEN` | No | Betfair session — returns empty if not set |
| _(none needed)_ | — | Supabase URL + anon key are embedded in `lib/api.ts` |

---

### VPS File Paths

- **Workspace**: `/root/.openclaw/workspace/prediction-edge/`
- **File read path**: Use full path like `/root/.openclaw/workspace/prediction-edge/lib/api.ts`
- **File patch path**: Same full path (NOT the `prediction_edge/` shorthand — that only works for dry runs)
- **Secrets**: `/root/.openclaw/secrets/deployment.env` (VERCEL_TOKEN)
- **Deploy**: Use `openclaw_deploy_prediction_edge` tool (takes 2-3 min, first attempt may timeout at 30s — retry to catch result)

---

### Files Modified (v2.2)

| File | Change |
|---|---|
| `lib/types.ts` | Added ArbSource, bundle/betfair types, liquidity/timeToExpiry fields |
| `lib/polymarket.ts` | Pagination (100 markets), CLOB token IDs, bundle arb scanner |
| `lib/kalshi.ts` | Bid/ask pricing fix, KalshiContract type with spread |
| `lib/odds-api.ts` | 18 AU sports, fetchAllAUSportsOdds(), graceful 404 handling |
| `lib/manifold.ts` | Marked play money, realMoney: false, limit raised to 60 |
| `lib/api.ts` | Full overhaul — inlined Betfair, Supabase client, missed arb tracker, latency alerts, platform health, 10+ new functions |
| `app/api/arbs/route.ts` | 5 endpoint handlers: default (+ tracker), missed, status, latency, alerts |
| `app/page.tsx` | Auto-refresh, 4 stat cards, platform status bar, Speed Edge tab, Missed Arbs tab, improved empty state |
| `components/arb-table.tsx` | Arb type badges, liquidity indicators, faster animations |

---

### UI Tabs (v2.2)

| Tab | Category ID | What it shows |
|---|---|---|
| All | `All` | All live arb opportunities |
| Prediction Markets | `Markets` | Raw Polymarket/Kalshi market listings |
| AFL, NRL, NBA, Cricket, Soccer, Tennis, UFC/MMA, NFL | sport names | Sport-filtered arbs |
| Politics | `Politics` | Political prediction market arbs |
| Speed Edge | `Speed` | Latency arbitrage alerts (Polymarket vs Kalshi divergences) |
| **Missed** | `Missed` | **NEW** — Historical missed arb opportunities from Supabase |
| News | `News` | Sports news feed |
