"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  ExternalLink,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  Trophy,
  Waves,
  X,
} from "lucide-react";

type ApiResp<T> = { ok: boolean; data: T; error?: string; meta?: any };

type LeaderType = "pnl" | "volume" | "roi";

type WhaleTier = "mega" | "large" | "medium" | string;

function pct01(n: number) {
  if (!Number.isFinite(n)) return "—";
  return `${(n * 100).toFixed(1)}%`;
}

// PolyScan divergence appears to be *percentage points* already (e.g. 21, -33), not 0.21.
function pp(n: number) {
  if (!Number.isFinite(n)) return "—";
  const sign = n > 0 ? "+" : "";
  return `${sign}${Number(n).toFixed(0)}pp`;
}

function money(n: any) {
  const num = Number(n);
  if (!Number.isFinite(num)) return "—";
  return `$${num.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
}

function shortAddr(addr: string) {
  if (!addr) return "";
  return addr.length > 12 ? `${addr.slice(0, 6)}…${addr.slice(-4)}` : addr;
}

function timeAgo(iso: string) {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "";
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h}h ago`;
  const d = Math.round(h / 24);
  return `${d}d ago`;
}

function TagChip({ text, tone = "gray" }: { text: string; tone?: "gray" | "emerald" | "amber" | "red" | "blue" }) {
  const toneClass =
    tone === "emerald"
      ? "bg-emerald-50 text-emerald-700 border-emerald-100"
      : tone === "amber"
        ? "bg-amber-50 text-amber-800 border-amber-100"
        : tone === "red"
          ? "bg-red-50 text-red-700 border-red-100"
          : tone === "blue"
            ? "bg-blue-50 text-blue-700 border-blue-100"
            : "bg-gray-50 text-gray-700 border-gray-200";

  return (
    <span className={`text-[10px] px-2 py-0.5 rounded-full border ${toneClass}`}>{text}</span>
  );
}

function JsonBlock({ value }: { value: any }) {
  const text = useMemo(() => {
    try {
      return JSON.stringify(value, null, 2);
    } catch {
      return String(value);
    }
  }, [value]);

  return (
    <pre className="text-[11px] leading-snug bg-gray-50 border border-gray-200 rounded-lg p-3 overflow-auto max-h-[420px]">
      {text}
    </pre>
  );
}

function KeyValueRow({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-1">
      <div className="text-xs text-gray-500">{k}</div>
      <div className="text-xs font-mono text-gray-900 truncate max-w-[65%] text-right">{v}</div>
    </div>
  );
}

function Modal({
  title,
  subtitle,
  onClose,
  children,
  link,
}: {
  title: string;
  subtitle?: string;
  link?: { href: string; label: string };
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-black/30" onClick={onClose} />
      <div className="absolute inset-x-0 top-10 sm:top-16 mx-auto max-w-3xl px-4">
        <div className="bg-white rounded-2xl border border-gray-200 shadow-xl overflow-hidden">
          <div className="p-4 border-b border-gray-100 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-bold text-gray-900 truncate">{title}</div>
              {subtitle && <div className="text-xs text-gray-500 mt-0.5 truncate">{subtitle}</div>}
            </div>
            <div className="flex items-center gap-2">
              {link && (
                <a
                  href={link.href}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg bg-gray-900 text-white hover:bg-gray-700"
                >
                  {link.label} <ExternalLink size={14} />
                </a>
              )}
              <button
                onClick={onClose}
                className="p-2 rounded-lg text-gray-500 hover:text-gray-900 hover:bg-gray-100"
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>
          </div>
          <div className="p-4">{children}</div>
        </div>
      </div>
    </div>
  );
}

const AUTO_REFRESH_MS = 60_000;
const WATCHLIST_KEY = "predictionedge.polyscan.watchlist.v1";

export function PolyScanSignals() {
  // Feeds
  const [divergence, setDivergence] = useState<any[]>([]);
  const [whales, setWhales] = useState<any[]>([]);
  const [leaders, setLeaders] = useState<any[]>([]);
  const [stats, setStats] = useState<any | null>(null);

  // UI state
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // Search
  const [searchQ, setSearchQ] = useState("");
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchResults, setSearchResults] = useState<any[]>([]);

  // Drilldowns
  const [selectedMarket, setSelectedMarket] = useState<{ slug?: string; id?: string; title?: string } | null>(null);
  const [marketDetail, setMarketDetail] = useState<any | null>(null);
  const [marketLoading, setMarketLoading] = useState(false);

  const [selectedTrader, setSelectedTrader] = useState<{ wallet: string; label?: string } | null>(null);
  const [traderDetail, setTraderDetail] = useState<any | null>(null);
  const [traderLoading, setTraderLoading] = useState(false);

  // Smart-money controls
  const [whaleMinUsd, setWhaleMinUsd] = useState(25_000);
  const [whaleTiers, setWhaleTiers] = useState<Record<string, boolean>>({ mega: true, large: true, medium: true });
  const [requiredAnomalyTags, setRequiredAnomalyTags] = useState<Record<string, boolean>>({
    new_wallet: false,
    concentration: false,
  });

  const [leaderType, setLeaderType] = useState<LeaderType>("pnl");

  // Watchlist
  const [watchlist, setWatchlist] = useState<string[]>([]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(WATCHLIST_KEY);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) setWatchlist(arr.filter((x) => typeof x === "string"));
      }
    } catch {
      // ignore
    }
  }, []);

  const setWatchlistSafe = useCallback((next: string[]) => {
    setWatchlist(next);
    try {
      localStorage.setItem(WATCHLIST_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }, []);

  const toggleWatch = useCallback(
    (slug?: string) => {
      if (!slug) return;
      setWatchlistSafe(
        watchlist.includes(slug)
          ? watchlist.filter((x) => x !== slug)
          : [...watchlist, slug].slice(0, 200)
      );
    },
    [watchlist, setWatchlistSafe]
  );

  const loadAll = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      setError(null);

      try {
        const [a, w, l, s] = await Promise.all([
          fetch("/api/polyscan/ai-vs-humans?limit=30").then((r) => r.json()) as Promise<ApiResp<any[]>>,
          fetch("/api/polyscan/whales?limit=30").then((r) => r.json()) as Promise<ApiResp<any[]>>,
          fetch(`/api/polyscan/leaderboard?type=${leaderType}&limit=15`).then((r) => r.json()) as Promise<ApiResp<any[]>>,
          fetch("/api/polyscan/stats").then((r) => r.json()) as Promise<ApiResp<any>>,
        ]);

        if (!a?.ok && a?.error) setError(a.error);
        setDivergence(Array.isArray(a?.data) ? a.data : []);
        setWhales(Array.isArray(w?.data) ? w.data : []);
        setLeaders(Array.isArray(l?.data) ? l.data : []);
        setStats(s?.ok ? s.data : null);
      } catch (e: any) {
        setError(e?.message || "Failed to load PolyScan signals");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [leaderType]
  );

  useEffect(() => {
    loadAll(false);
  }, [loadAll]);

  useEffect(() => {
    const t = setInterval(() => loadAll(true), AUTO_REFRESH_MS);
    return () => clearInterval(t);
  }, [loadAll]);

  // Search (debounced)
  useEffect(() => {
    const q = searchQ.trim();
    if (!q) {
      setSearchResults([]);
      return;
    }

    const t = setTimeout(async () => {
      setSearchLoading(true);
      try {
        const res = (await fetch(`/api/polyscan/search?q=${encodeURIComponent(q)}`).then((r) => r.json())) as ApiResp<any[]>;
        setSearchResults(Array.isArray(res?.data) ? res.data : []);
      } catch {
        setSearchResults([]);
      } finally {
        setSearchLoading(false);
      }
    }, 300);

    return () => clearTimeout(t);
  }, [searchQ]);

  // Market detail fetch
  useEffect(() => {
    if (!selectedMarket) return;

    let cancelled = false;
    (async () => {
      setMarketLoading(true);
      setMarketDetail(null);
      try {
        const qs = new URLSearchParams();
        if (selectedMarket.slug) qs.set("slug", selectedMarket.slug);
        if (selectedMarket.id) qs.set("id", selectedMarket.id);

        const res = (await fetch(`/api/polyscan/market?${qs.toString()}`).then((r) => r.json())) as ApiResp<any>;
        if (cancelled) return;
        setMarketDetail(res?.ok ? res.data : null);
      } catch {
        if (!cancelled) setMarketDetail(null);
      } finally {
        if (!cancelled) setMarketLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [selectedMarket]);

  // Trader detail fetch
  useEffect(() => {
    if (!selectedTrader) return;

    let cancelled = false;
    (async () => {
      setTraderLoading(true);
      setTraderDetail(null);
      try {
        const res = (await fetch(`/api/polyscan/trader?wallet=${encodeURIComponent(selectedTrader.wallet)}`).then((r) => r.json())) as ApiResp<any>;
        if (cancelled) return;
        setTraderDetail(res?.ok ? res.data : null);
      } catch {
        if (!cancelled) setTraderDetail(null);
      } finally {
        if (!cancelled) setTraderLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [selectedTrader]);

  const statsChips = useMemo(() => {
    if (!stats || typeof stats !== "object") return [] as Array<{ label: string; value: string }>;
    const chips: Array<{ label: string; value: string }> = [];

    const totalMarkets = (stats.total_markets ?? stats.markets ?? stats.totalMarkets) as any;
    const trackedTraders = (stats.tracked_traders ?? stats.traders ?? stats.totalTraders) as any;

    if (totalMarkets !== undefined) chips.push({ label: "Markets", value: String(totalMarkets) });
    if (trackedTraders !== undefined) chips.push({ label: "Tracked traders", value: String(trackedTraders) });

    return chips;
  }, [stats]);

  const whaleFiltersActive = useMemo(() => {
    const tagOn = Object.values(requiredAnomalyTags).some(Boolean);
    const tiersAll = Object.values(whaleTiers).every(Boolean);
    return whaleMinUsd !== 25_000 || tagOn || !tiersAll;
  }, [whaleMinUsd, requiredAnomalyTags, whaleTiers]);

  const filteredWhales = useMemo(() => {
    const mustTags = Object.entries(requiredAnomalyTags)
      .filter(([, v]) => v)
      .map(([k]) => k);

    return (whales || [])
      .filter((w) => {
        const amount = Number(w.amount_usd ?? w.size ?? 0);
        if (Number.isFinite(whaleMinUsd) && amount < whaleMinUsd) return false;

        const tier: WhaleTier = w.tier || "";
        if (tier && whaleTiers[tier] === false) return false;

        if (mustTags.length > 0) {
          const tags = Array.isArray(w.anomaly_tags) ? (w.anomaly_tags as string[]) : [];
          for (const t of mustTags) {
            if (!tags.includes(t)) return false;
          }
        }

        return true;
      })
      .sort((a, b) => Number(b.amount_usd ?? b.size ?? 0) - Number(a.amount_usd ?? a.size ?? 0));
  }, [whales, whaleMinUsd, whaleTiers, requiredAnomalyTags]);

  const whaleSummary = useMemo(() => {
    const sum = filteredWhales.reduce((s, w) => s + Number(w.amount_usd ?? w.size ?? 0), 0);
    const mega = filteredWhales.filter((w) => (w.tier || "").toLowerCase() === "mega").length;
    const large = filteredWhales.filter((w) => (w.tier || "").toLowerCase() === "large").length;
    const medium = filteredWhales.filter((w) => (w.tier || "").toLowerCase() === "medium").length;
    return { sum, mega, large, medium, count: filteredWhales.length };
  }, [filteredWhales]);

  const topWallets = useMemo(() => {
    const m = new Map<string, { wallet: string; count: number; sum: number; max: number }>();
    for (const w of filteredWhales) {
      const wallet = String(w.wallet || w.address || w.trader_wallet || "");
      if (!wallet) continue;
      const amt = Number(w.amount_usd ?? w.size ?? 0);
      const cur = m.get(wallet) || { wallet, count: 0, sum: 0, max: 0 };
      cur.count += 1;
      cur.sum += Number.isFinite(amt) ? amt : 0;
      cur.max = Math.max(cur.max, Number.isFinite(amt) ? amt : 0);
      m.set(wallet, cur);
    }
    return [...m.values()].sort((a, b) => b.sum - a.sum).slice(0, 8);
  }, [filteredWhales]);

  const lastUpdated = useMemo(() => {
    // prefer meta from ai-vs-humans (it has last_updated), but any is fine
    const lu = (stats as any)?.last_updated || (stats as any)?.lastUpdated;
    if (typeof lu === "string") return lu;
    return null;
  }, [stats]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
            <Sparkles size={18} className="text-purple-600" /> PolyScan Signals
          </h2>
          <p className="text-xs text-gray-500 mt-1">
            Smart-money radar (whales + anomalies + wallet drilldowns). Treat as leads; validate before sizing.
          </p>
          <div className="mt-3 flex items-center gap-2 flex-wrap">
            {statsChips.map((c) => (
              <TagChip key={c.label} text={`${c.label}: ${c.value}`} />
            ))}
            <TagChip text={`Watchlist: ${watchlist.length}`} tone={watchlist.length ? "amber" : "gray"} />
            {lastUpdated && <TagChip text={`Updated: ${new Date(lastUpdated).toLocaleString()}`} />}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => loadAll(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-2 text-xs px-3 py-2 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 disabled:opacity-50"
          >
            <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} /> Refresh
          </button>
          {loading ? (
            <span className="text-xs text-gray-400">Loading…</span>
          ) : error ? (
            <span className="text-xs text-red-600">{error}</span>
          ) : (
            <span className="text-xs text-green-700">Live</span>
          )}
        </div>
      </div>

      {/* Search */}
      <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm">
        <div className="flex items-center gap-2">
          <div className="p-2 rounded-lg bg-gray-50 border border-gray-200 text-gray-500">
            <Search size={16} />
          </div>
          <input
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder="Search markets (PolyScan)…"
            className="flex-1 text-sm px-3 py-2 rounded-lg border border-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-200"
          />
          {searchLoading && <span className="text-xs text-gray-400">Searching…</span>}
        </div>

        {searchQ.trim() && (
          <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-2">
            {searchResults.slice(0, 6).map((m, i) => (
              <button
                key={m.slug || m.id || i}
                onClick={() => setSelectedMarket({ slug: m.slug, id: m.id, title: m.title || m.question || m.slug })}
                className="text-left p-3 rounded-lg border border-gray-100 hover:border-blue-200 hover:bg-blue-50 transition"
              >
                <div className="text-sm font-semibold text-gray-900 line-clamp-2">{m.title || m.question || m.slug || "Market"}</div>
                <div className="text-xs text-gray-500 mt-1 flex items-center justify-between">
                  <span>{m.category || ""}</span>
                  {m.volume_usd !== undefined && <span className="font-mono">Vol {money(m.volume_usd)}</span>}
                </div>
              </button>
            ))}
            {!searchLoading && searchResults.length === 0 && <div className="text-xs text-gray-400 p-3">No results.</div>}
          </div>
        )}
      </div>

      {/* Smart money controls */}
      <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="text-sm font-bold text-gray-900 flex items-center gap-2">
            <Waves size={16} className="text-emerald-600" /> Whale Filters
            {whaleFiltersActive && <TagChip text="filtered" tone="blue" />}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <label className="text-xs text-gray-600">Min $</label>
            <input
              type="number"
              value={whaleMinUsd}
              onChange={(e) => setWhaleMinUsd(Number(e.target.value || 0))}
              className="w-28 text-xs px-2 py-1.5 rounded-lg border border-gray-200"
            />

            <div className="flex items-center gap-1">
              {(["mega", "large", "medium"] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setWhaleTiers((p) => ({ ...p, [t]: !p[t] }))}
                  className={`text-[11px] px-2 py-1 rounded-full border transition ${
                    whaleTiers[t]
                      ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                      : "bg-white text-gray-500 border-gray-200"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1">
              {(["new_wallet", "concentration"] as const).map((tag) => (
                <button
                  key={tag}
                  onClick={() => setRequiredAnomalyTags((p) => ({ ...p, [tag]: !p[tag] }))}
                  className={`text-[11px] px-2 py-1 rounded-full border transition ${
                    requiredAnomalyTags[tag]
                      ? "bg-amber-50 text-amber-900 border-amber-200"
                      : "bg-white text-gray-500 border-gray-200"
                  }`}
                >
                  {tag}
                </button>
              ))}
            </div>

            <button
              onClick={() => {
                setWhaleMinUsd(25_000);
                setWhaleTiers({ mega: true, large: true, medium: true });
                setRequiredAnomalyTags({ new_wallet: false, concentration: false });
              }}
              className="text-[11px] px-2 py-1 rounded-full border border-gray-200 text-gray-600 hover:bg-gray-50"
            >
              Reset
            </button>
          </div>
        </div>

        <div className="mt-3 flex items-center gap-2 flex-wrap text-xs text-gray-500">
          <TagChip text={`Trades: ${whaleSummary.count}`} tone="emerald" />
          <TagChip text={`Sum: ${money(whaleSummary.sum)}`} tone="emerald" />
          <TagChip text={`mega: ${whaleSummary.mega}`} />
          <TagChip text={`large: ${whaleSummary.large}`} />
          <TagChip text={`medium: ${whaleSummary.medium}`} />
        </div>
      </div>

      {/* Main: smart money */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Whale Feed (main) */}
        <div className="lg:col-span-2 bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-gray-800">
              <Waves size={16} className="text-emerald-600" /> Whale Activity
            </div>
            <TagChip text="Flow" tone="emerald" />
          </div>

          <div className="space-y-2">
            {filteredWhales.slice(0, 20).map((w, i) => {
              const wallet = String(w.wallet || w.address || w.trader_wallet || "");
              const amount = Number(w.amount_usd ?? w.size ?? 0);
              const tier = String(w.tier || "");
              const tags: string[] = Array.isArray(w.anomaly_tags) ? w.anomaly_tags : [];
              const marketSlug = w.market_slug || w.slug || w.polymarketEventSlug;

              const watched = marketSlug && watchlist.includes(String(marketSlug));

              return (
                <div key={w.tx_hash || w.id || i} className="p-3 rounded-lg border border-gray-100 hover:border-emerald-200 transition">
                  <div className="flex items-start justify-between gap-3">
                    <button
                      onClick={() => {
                        if (marketSlug) setSelectedMarket({ slug: String(marketSlug), title: w.market_title || w.title || marketSlug });
                      }}
                      className="text-left flex-1 min-w-0"
                    >
                      <div className="text-sm font-semibold text-gray-900 line-clamp-2">
                        {w.market_title || w.title || marketSlug || "Whale trade"}
                      </div>
                      <div className="mt-1 flex items-center gap-2 flex-wrap">
                        {tier && <TagChip text={tier} tone={tier === "mega" ? "red" : tier === "large" ? "amber" : "gray"} />}
                        {w.side && <TagChip text={String(w.side)} tone="blue" />}
                        {w.outcome && <TagChip text={String(w.outcome)} />}
                        {Number.isFinite(w.price) && <TagChip text={`px ${Number(w.price).toFixed(3)}`} />}
                        {w.timestamp && <TagChip text={timeAgo(String(w.timestamp))} />}
                        {w.market_category && <TagChip text={String(w.market_category)} />}
                      </div>
                    </button>

                    <button
                      onClick={() => toggleWatch(String(marketSlug || ""))}
                      className={`p-2 rounded-lg border transition ${
                        watched
                          ? "bg-amber-50 border-amber-200 text-amber-700"
                          : "bg-white border-gray-200 text-gray-400 hover:bg-gray-50"
                      }`}
                      aria-label="Toggle watch"
                      title={watched ? "Remove from watchlist" : "Add to watchlist"}
                    >
                      <Star size={16} className={watched ? "text-amber-600" : "text-gray-400"} fill={watched ? "currentColor" : "none"} />
                    </button>
                  </div>

                  <div className="mt-2 flex items-center justify-between gap-3 text-xs">
                    <div className="text-gray-500">
                      Size: <span className="font-mono text-gray-900">{money(amount)}</span>
                    </div>
                    {wallet && (
                      <button
                        onClick={() => setSelectedTrader({ wallet, label: shortAddr(wallet) })}
                        className="text-emerald-700 hover:underline"
                      >
                        Trader: {shortAddr(wallet)}
                      </button>
                    )}
                  </div>

                  {tags.length > 0 && (
                    <div className="mt-2 flex items-center gap-1 flex-wrap">
                      {tags.slice(0, 6).map((t) => (
                        <TagChip
                          key={t}
                          text={t}
                          tone={t === "new_wallet" ? "amber" : t === "concentration" ? "red" : "gray"}
                        />
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            {!loading && filteredWhales.length === 0 && (
              <div className="text-xs text-gray-400">No whale trades matched your filters.</div>
            )}
          </div>
        </div>

        {/* Right rail */}
        <div className="space-y-4">
          {/* Top wallets */}
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <div className="text-sm font-semibold text-gray-800 flex items-center gap-2">
                <Trophy size={16} className="text-amber-600" /> Top wallets (from this feed)
              </div>
              <TagChip text="Agg" tone="amber" />
            </div>
            <div className="space-y-2">
              {topWallets.map((t) => (
                <button
                  key={t.wallet}
                  onClick={() => setSelectedTrader({ wallet: t.wallet, label: shortAddr(t.wallet) })}
                  className="w-full text-left p-3 rounded-lg border border-gray-100 hover:border-amber-200 hover:bg-amber-50 transition"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="text-xs font-medium text-gray-700">{shortAddr(t.wallet)}</div>
                    <div className="text-xs font-mono text-gray-900">{money(t.sum)}</div>
                  </div>
                  <div className="mt-1 text-[11px] text-gray-500 flex items-center justify-between">
                    <span>{t.count} trades</span>
                    <span className="font-mono">max {money(t.max)}</span>
                  </div>
                </button>
              ))}
              {!loading && topWallets.length === 0 && <div className="text-xs text-gray-400">No wallets yet.</div>}
            </div>
          </div>

          {/* Leaderboard (upstream-dependent) */}
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <div className="text-sm font-semibold text-gray-800 flex items-center gap-2">
                <Trophy size={16} className="text-amber-600" /> Leaderboard
              </div>
              <div className="flex items-center gap-1">
                {(["pnl", "volume", "roi"] as LeaderType[]).map((t) => (
                  <button
                    key={t}
                    onClick={() => setLeaderType(t)}
                    className={`text-[11px] px-2 py-1 rounded-full border ${
                      leaderType === t
                        ? "bg-amber-50 text-amber-900 border-amber-200"
                        : "bg-white text-gray-500 border-gray-200 hover:bg-gray-50"
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              {(leaders || []).slice(0, 10).map((t, i) => {
                const wallet = String(t.wallet || t.address || "");
                const label = t.name || (wallet ? shortAddr(wallet) : `Trader ${i + 1}`);
                const metric =
                  t.roi ?? t.roi_pct ?? t.pnl ?? t.pnl_usd ?? t.volume ?? t.volume_usd ?? undefined;

                return (
                  <button
                    key={wallet || i}
                    onClick={() => wallet && setSelectedTrader({ wallet, label })}
                    className="w-full text-left p-3 rounded-lg border border-gray-100 hover:border-amber-200 hover:bg-amber-50 transition flex items-center justify-between"
                  >
                    <div className="text-xs text-gray-700 truncate max-w-[190px] font-medium">{label}</div>
                    <div className="text-xs font-mono text-gray-900">
                      {typeof metric === "number" ? (leaderType === "roi" ? `${metric}%` : money(metric)) : "—"}
                    </div>
                  </button>
                );
              })}
              {!loading && leaders.length === 0 && (
                <div className="text-xs text-gray-400">
                  Upstream returned no leaderboard rows for <span className="font-mono">{leaderType}</span>.
                </div>
              )}
            </div>
          </div>

          {/* Divergence (secondary) */}
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-gray-800">
                <Activity size={16} className="text-blue-600" /> AI vs Humans
              </div>
              <TagChip text="Secondary" tone="blue" />
            </div>
            <div className="space-y-2">
              {(divergence || []).slice(0, 6).map((m, i) => (
                <button
                  key={m.slug || m.id || i}
                  onClick={() => setSelectedMarket({ slug: m.slug, id: m.id, title: m.title || m.question || m.slug })}
                  className="w-full text-left p-3 rounded-lg border border-gray-100 hover:border-blue-200 hover:bg-blue-50 transition"
                >
                  <div className="text-sm font-semibold text-gray-900 line-clamp-2">{m.title || m.question || m.slug || "Market"}</div>
                  <div className="mt-1 grid grid-cols-3 gap-2 text-[11px] text-gray-500">
                    <div>
                      <div className="text-gray-400">AI</div>
                      <div className="font-mono text-gray-900">{m.aiConsensus !== undefined ? pct01(Number(m.aiConsensus)) : "—"}</div>
                    </div>
                    <div>
                      <div className="text-gray-400">Mkt</div>
                      <div className="font-mono text-gray-900">{m.polymarketPrice !== undefined ? pct01(Number(m.polymarketPrice)) : "—"}</div>
                    </div>
                    <div>
                      <div className="text-gray-400">Diff</div>
                      <div className="font-mono text-gray-900">{m.divergence !== undefined ? pp(Number(m.divergence)) : "—"}</div>
                    </div>
                  </div>
                </button>
              ))}
              {!loading && divergence.length === 0 && <div className="text-xs text-gray-400">No divergence items returned.</div>}
            </div>
          </div>
        </div>
      </div>

      <div className="text-[11px] text-gray-400">
        Note: PolyScan is public/no-auth. We cache and degrade gracefully, but treat it as enrichment.
      </div>

      {/* Modals */}
      {selectedMarket && (
        <Modal
          title={selectedMarket.title || selectedMarket.slug || "Market"}
          subtitle={selectedMarket.slug ? `slug: ${selectedMarket.slug}` : selectedMarket.id ? `id: ${selectedMarket.id}` : undefined}
          link={selectedMarket.slug ? { href: `https://polymarketscan.org/market/${selectedMarket.slug}`, label: "Open" } : undefined}
          onClose={() => setSelectedMarket(null)}
        >
          {marketLoading ? (
            <div className="text-sm text-gray-500">Loading market detail…</div>
          ) : marketDetail ? (
            <div className="space-y-3">
              <div className="bg-white border border-gray-200 rounded-lg p-3">
                <KeyValueRow k="yes" v={marketDetail.yes_price !== undefined ? pct01(Number(marketDetail.yes_price)) : "—"} />
                <KeyValueRow k="no" v={marketDetail.no_price !== undefined ? pct01(Number(marketDetail.no_price)) : "—"} />
                <KeyValueRow k="volume" v={marketDetail.volume_usd !== undefined ? money(marketDetail.volume_usd) : "—"} />
                <KeyValueRow k="liquidity" v={marketDetail.liquidity_usd !== undefined ? money(marketDetail.liquidity_usd) : "—"} />
                <KeyValueRow k="closes" v={marketDetail.closes_at ? String(marketDetail.closes_at) : "—"} />
              </div>
              <JsonBlock value={marketDetail} />
            </div>
          ) : (
            <div className="text-sm text-gray-500">No market detail returned.</div>
          )}
        </Modal>
      )}

      {selectedTrader && (
        <Modal
          title={selectedTrader.label || selectedTrader.wallet}
          subtitle={`wallet: ${selectedTrader.wallet}`}
          link={{ href: `https://polymarketscan.org/address/${selectedTrader.wallet}`, label: "Open" }}
          onClose={() => setSelectedTrader(null)}
        >
          {traderLoading ? (
            <div className="text-sm text-gray-500">Loading trader profile…</div>
          ) : traderDetail ? (
            <div className="space-y-3">
              <div className="bg-white border border-gray-200 rounded-lg p-3">
                <div className="text-xs font-semibold text-gray-800">Badges</div>
                <div className="mt-2 flex items-center gap-1 flex-wrap">
                  {Array.isArray(traderDetail.badges) && traderDetail.badges.length > 0 ? (
                    traderDetail.badges.slice(0, 12).map((b: any, i: number) => (
                      <TagChip key={`${b.badge_type}-${i}`} text={String(b.badge_type || "badge")} tone="amber" />
                    ))
                  ) : (
                    <div className="text-xs text-gray-400">No badges returned.</div>
                  )}
                </div>
              </div>
              <JsonBlock value={traderDetail} />
            </div>
          ) : (
            <div className="text-sm text-gray-500">No trader profile returned.</div>
          )}
        </Modal>
      )}
    </div>
  );
}
