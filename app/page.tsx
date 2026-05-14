"use client";

import { useEffect, useState, useCallback } from "react";
import { ArbOpportunity } from "@/lib/types";
import { ArbTable } from "@/components/arb-table";
import { Calculator } from "@/components/calculator";
import { NewsFeed } from "@/components/news-feed";
import { PredictionMarketsTable } from "@/components/prediction-markets-table";
import { PolyScanSignals } from "@/components/polyscan-signals";
import {
  Activity,
  ArrowUpRight,
  ShieldCheck,
  Zap,
  Trophy,
  LayoutGrid,
  Banknote,
  Swords,
  Dribbble,
  Target,
  Newspaper,
  RefreshCw,
  Clock,
} from "lucide-react";

const CATEGORIES = [
  { id: "All", label: "All", icon: LayoutGrid },
  { id: "Markets", label: "Prediction Markets", icon: LayoutGrid },
  { id: "AFL", label: "AFL", icon: Trophy },
  { id: "NRL", label: "NRL", icon: Trophy },
  { id: "NBA", label: "NBA", icon: Dribbble },
  { id: "Cricket", label: "Cricket", icon: Target },
  { id: "Soccer", label: "Soccer", icon: Activity },
  { id: "Tennis", label: "Tennis", icon: Activity },
  { id: "UFC", label: "UFC / MMA", icon: Swords },
  { id: "NFL", label: "NFL", icon: Trophy },
  { id: "Politics", label: "Politics", icon: Banknote },
  { id: "Speed", label: "Speed Edge", icon: Zap },
  { id: "PolyScan", label: "PolyScan", icon: ShieldCheck },
  { id: "Missed", label: "Missed", icon: Clock },
  { id: "News", label: "News", icon: Newspaper },
];

const REFRESH_INTERVAL = 30_000;

export default function Home() {
  const [opportunities, setOpportunities] = useState<ArbOpportunity[]>([]);
  const [filteredOpps, setFilteredOpps] = useState<ArbOpportunity[]>([]);
  const [selectedArb, setSelectedArb] = useState<ArbOpportunity | null>(null);
  const [activeCategory, setActiveCategory] = useState("All");
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [latencyAlerts, setLatencyAlerts] = useState<any[]>([]);
  const [latencyLoading, setLatencyLoading] = useState(false);
  const [platformStatus, setPlatformStatus] = useState<any[]>([]);
  const [missedArbs, setMissedArbs] = useState<any[]>([]);
  const [missedLoading, setMissedLoading] = useState(false);

  const fetchData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    try {
      const res = await fetch("/api/arbs");
      const data = await res.json();
      const opps = Array.isArray(data) ? data : [];
      setOpportunities(opps);
      setLastUpdated(new Date());
    } catch {
      if (!isRefresh) setOpportunities([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { fetchData(false); }, [fetchData]);

  // Fetch platform status on load
  useEffect(() => {
    fetch("/api/arbs?type=status")
      .then((res) => res.json())
      .then((data) => setPlatformStatus(Array.isArray(data) ? data : []))
      .catch(() => {});
  }, []);

  // Auto-refresh every 30s
  useEffect(() => {
    const interval = setInterval(() => fetchData(true), REFRESH_INTERVAL);
    return () => clearInterval(interval);
  }, [fetchData]);

  // Fetch latency alerts when Speed tab is active
  useEffect(() => {
    if (activeCategory !== "Speed") return;
    setLatencyLoading(true);
    fetch("/api/arbs?type=latency")
      .then((res) => res.json())
      .then((data) => setLatencyAlerts(Array.isArray(data) ? data : []))
      .catch(() => setLatencyAlerts([]))
      .finally(() => setLatencyLoading(false));
  }, [activeCategory]);

  // Auto-refresh latency alerts every 30s when on Speed tab
  useEffect(() => {
    if (activeCategory !== "Speed") return;
    const interval = setInterval(() => {
      fetch("/api/arbs?type=latency")
        .then((res) => res.json())
        .then((data) => setLatencyAlerts(Array.isArray(data) ? data : []))
        .catch(() => {});
    }, REFRESH_INTERVAL);
    return () => clearInterval(interval);
  }, [activeCategory]);

  // Fetch missed arbs when Missed tab is active
  useEffect(() => {
    if (activeCategory !== "Missed") return;
    setMissedLoading(true);
    fetch("/api/arbs?type=missed")
      .then((res) => res.json())
      .then((data) => setMissedArbs(Array.isArray(data) ? data : []))
      .catch(() => setMissedArbs([]))
      .finally(() => setMissedLoading(false));
  }, [activeCategory]);

  // Auto-refresh missed arbs every 30s
  useEffect(() => {
    if (activeCategory !== "Missed") return;
    const interval = setInterval(() => {
      fetch("/api/arbs?type=missed")
        .then((res) => res.json())
        .then((data) => setMissedArbs(Array.isArray(data) ? data : []))
        .catch(() => {});
    }, REFRESH_INTERVAL);
    return () => clearInterval(interval);
  }, [activeCategory]);

  useEffect(() => {
    if (activeCategory === "All" || activeCategory === "News" || activeCategory === "Markets" || activeCategory === "Speed" || activeCategory === "Missed" || activeCategory === "PolyScan") {
      setFilteredOpps(opportunities);
    } else {
      setFilteredOpps(
        opportunities.filter(
          (o) =>
            o.event.category.toLowerCase().includes(activeCategory.toLowerCase()) ||
            o.event.name.toLowerCase().includes(activeCategory.toLowerCase())
        )
      );
    }
  }, [activeCategory, opportunities]);

  return (
    <div className="min-h-screen bg-gray-50 font-sans text-gray-900 selection:bg-blue-100 pb-20">
      <header className="bg-white border-b border-gray-200 sticky top-0 z-40 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center text-white shadow-blue-200 shadow-lg">
              <Zap size={20} fill="currentColor" />
            </div>
            <span className="text-xl font-bold tracking-tight">
              Prediction<span className="text-blue-600">Edge</span>
            </span>
            <span className="text-[10px] bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded font-bold ml-1">v2</span>
          </div>

          <div className="flex items-center gap-4 text-sm font-medium text-gray-500">
            <div className="hidden md:flex items-center gap-2 px-3 py-1.5 bg-green-50 text-green-700 rounded-full border border-green-100">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-green-500"></span>
              </span>
              Live Scanner
              {lastUpdated && (
                <span className="text-[10px] text-green-600 ml-1">
                  {lastUpdated.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                </span>
              )}
            </div>
            <button
              onClick={() => fetchData(true)}
              disabled={refreshing}
              className="p-2 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-full transition-all disabled:opacity-50"
            >
              <RefreshCw size={16} className={refreshing ? "animate-spin" : ""} />
            </button>
            <button className="bg-gray-900 text-white px-4 py-2 rounded-lg hover:bg-gray-800 transition-colors font-semibold shadow-md">
              Get Pro
            </button>
          </div>
        </div>

        <div className="border-t border-gray-100 overflow-x-auto no-scrollbar">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <nav className="flex space-x-1 h-12 items-center">
              {CATEGORIES.map((cat) => {
                const Icon = cat.icon;
                const isActive = activeCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    onClick={() => setActiveCategory(cat.id)}
                    className={`
                      flex items-center gap-2 px-4 h-9 rounded-full text-sm font-medium whitespace-nowrap transition-all
                      ${isActive ? "bg-blue-600 text-white shadow-md" : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"}
                    `}
                  >
                    <Icon size={16} className={isActive ? "text-white" : "text-gray-400"} />
                    {cat.label}
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm hover:border-blue-200 transition-all">
            <div className="text-sm font-medium text-gray-500 mb-1">Total Opportunities</div>
            <div className="text-3xl font-extrabold text-gray-900 tracking-tight">{opportunities.length}</div>
            <div className="text-xs text-green-600 mt-1.5 flex items-center gap-1 font-medium">
              <ArrowUpRight size={14} strokeWidth={3} /> +{opportunities.filter((o) => o.roi > 0.03).length} High Value
            </div>
          </div>

          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm hover:border-green-200 transition-all">
            <div className="text-sm font-medium text-gray-500 mb-1">Best ROI</div>
            <div className="text-3xl font-extrabold text-green-600 tracking-tight">
              {opportunities.length > 0 ? `${(Math.max(...opportunities.map((o) => o.roi)) * 100).toFixed(2)}%` : "0.00%"}
            </div>
            <div className="text-xs text-gray-400 mt-1.5 font-medium">Net return after friction</div>
          </div>

          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm hover:border-purple-200 transition-all">
            <div className="text-sm font-medium text-gray-500 mb-1">Bundle Arbs</div>
            <div className="text-3xl font-extrabold text-purple-600 tracking-tight">{opportunities.filter((o) => o.arbSource === "bundle").length}</div>
            <div className="text-xs text-purple-500 mt-1.5 font-medium">Risk-free multi-outcome</div>
          </div>

          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm hover:border-orange-200 transition-all">
            <div className="text-sm font-medium text-gray-500 mb-1">Betfair Arbs</div>
            <div className="text-3xl font-extrabold text-orange-600 tracking-tight">{opportunities.filter((o) => o.arbSource === "betfair_vs_book").length}</div>
            <div className="text-xs text-orange-500 mt-1.5 font-medium">Exchange vs bookmaker</div>
          </div>
        </div>

        {/* Platform Status Bar */}
        {platformStatus.length > 0 && (
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-gray-500 uppercase tracking-wider">
                <Activity size={14} />
                API Status
              </div>
              <div className="flex items-center gap-4 flex-wrap">
                {platformStatus.map((p: any) => (
                  <div key={p.name} className="flex items-center gap-2 text-sm">
                    <span className={`flex h-2.5 w-2.5 rounded-full ${p.status === "online" ? "bg-green-500" : p.status === "not_configured" ? "bg-yellow-400" : "bg-red-500"}`}>
                      {p.status === "online" && (
                        <span className="animate-ping absolute inline-flex h-2.5 w-2.5 rounded-full bg-green-400 opacity-75"></span>
                      )}
                    </span>
                    <span className="font-medium text-gray-700">{p.name}</span>
                    <span className={`text-xs ${p.status === "online" ? "text-green-600" : p.status === "not_configured" ? "text-yellow-600" : "text-red-600"}`}>
                      {p.status === "online" ? (p.latencyMs ? `${p.latencyMs}ms` : "Connected") : p.status === "not_configured" ? "Not configured" : "Offline"}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
              <ShieldCheck className="text-blue-600" size={20} />
              {activeCategory === "News"
                ? "Sports News"
                : activeCategory === "Markets"
                ? "Prediction Markets"
                : activeCategory === "All"
                ? "Verified Opportunities"
                : `${activeCategory} Opportunities`}
            </h2>
            {activeCategory !== "News" && activeCategory !== "Markets" && (
              <div className="flex items-center gap-3 text-sm text-gray-500">
                <span>Found <span className="font-bold text-gray-900">{filteredOpps.length}</span> results</span>
                {refreshing && (
                  <span className="flex items-center gap-1 text-blue-600 text-xs font-medium">
                    <RefreshCw size={12} className="animate-spin" /> Updating...
                  </span>
                )}
              </div>
            )}
          </div>

          {activeCategory === "Missed" ? (
            missedLoading ? (
              <div className="bg-white h-64 rounded-xl border border-gray-200 flex flex-col items-center justify-center text-gray-400">
                <div className="w-8 h-8 border-4 border-amber-100 border-t-amber-600 rounded-full animate-spin mb-4"></div>
                <p className="font-medium">Loading missed opportunities...</p>
              </div>
            ) : missedArbs.length > 0 ? (
              <div className="space-y-3">
                <div className="bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200 rounded-xl p-4 mb-4">
                  <div className="flex items-center gap-2 mb-1">
                    <Clock size={16} className="text-amber-600" />
                    <span className="text-sm font-bold text-amber-800">Missed Arb Opportunities</span>
                  </div>
                  <p className="text-xs text-amber-700">These arbitrage windows appeared and closed before action was taken. Shows the last 4 hours of missed arbs — use this to understand the frequency and size of real opportunities.</p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
                  <div className="bg-white rounded-lg border border-gray-200 p-3 text-center">
                    <div className="text-2xl font-bold text-amber-600">{missedArbs.length}</div>
                    <div className="text-[11px] text-gray-500">Total missed</div>
                  </div>
                  <div className="bg-white rounded-lg border border-gray-200 p-3 text-center">
                    <div className="text-2xl font-bold text-green-600">
                      {missedArbs.length > 0 ? `${(Math.max(...missedArbs.map((m: any) => m.peakRoi)) * 100).toFixed(2)}%` : "0%"}
                    </div>
                    <div className="text-[11px] text-gray-500">Best peak ROI</div>
                  </div>
                  <div className="bg-white rounded-lg border border-gray-200 p-3 text-center">
                    <div className="text-2xl font-bold text-gray-700">
                      {missedArbs.length > 0 ? `${(missedArbs.reduce((s: number, m: any) => s + m.peakRoi, 0) / missedArbs.length * 100).toFixed(2)}%` : "0%"}
                    </div>
                    <div className="text-[11px] text-gray-500">Avg peak ROI</div>
                  </div>
                </div>

                {missedArbs.map((missed: any, idx: number) => {
                  const minutesAgo = Math.round((Date.now() - new Date(missed.missedAt).getTime()) / 60000);
                  const isRecent = minutesAgo < 10;
                  const isMedium = minutesAgo < 60;
                  const borderColor = isRecent ? "border-red-300 bg-red-50" : isMedium ? "border-amber-300 bg-amber-50" : "border-gray-200 bg-white";
                  const timeBadgeColor = isRecent ? "bg-red-100 text-red-700" : isMedium ? "bg-amber-100 text-amber-700" : "bg-gray-100 text-gray-600";
                  const typeBadge = missed.arbSource === "bundle" ? "bg-purple-100 text-purple-700" : missed.arbSource === "betfair_vs_book" ? "bg-orange-100 text-orange-700" : missed.arbSource === "pred_vs_pred" ? "bg-blue-100 text-blue-700" : "bg-green-100 text-green-700";
                  const typeLabel = missed.arbSource === "bundle" ? "BUNDLE" : missed.arbSource === "betfair_vs_book" ? "BETFAIR" : missed.arbSource === "pred_vs_pred" ? "PRED" : "BOOK";
                  return (
                    <div key={missed.id || idx} className={`rounded-xl border p-4 ${borderColor} transition-all hover:shadow-md`}>
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase ${typeBadge}`}>{typeLabel}</span>
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${timeBadgeColor}`}>
                              {minutesAgo < 1 ? "Just now" : minutesAgo < 60 ? `${minutesAgo}m ago` : `${Math.round(minutesAgo / 60)}h ago`}
                            </span>
                            {missed.durationSeconds > 0 && (
                              <span className="text-[10px] text-gray-400">
                                Visible for {missed.durationSeconds < 60 ? `${missed.durationSeconds}s` : `${Math.round(missed.durationSeconds / 60)}m`}
                              </span>
                            )}
                          </div>
                          <h3 className="font-bold text-gray-900 text-sm leading-snug mb-2 truncate">{missed.eventName}</h3>
                          <div className="flex items-center gap-4 text-xs mb-2">
                            <div className="flex items-center gap-1.5">
                              <span className="font-medium text-gray-500">Peak ROI:</span>
                              <span className="font-bold text-green-600 text-sm">{(missed.peakRoi * 100).toFixed(2)}%</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <span className="font-medium text-gray-500">Last ROI:</span>
                              <span className="font-bold text-gray-700">{(missed.lastSeenRoi * 100).toFixed(2)}%</span>
                            </div>
                          </div>
                          <div className="text-[11px] text-gray-500 truncate">{missed.sideALabel}</div>
                          <div className="text-[11px] text-gray-400 truncate">{missed.sideBLabel}</div>
                        </div>
                        <div className="flex flex-col gap-1.5 shrink-0 items-end">
                          <div className="text-right">
                            <div className="text-2xl font-extrabold text-amber-600">{(missed.peakRoi * 100).toFixed(1)}%</div>
                            <div className="text-[10px] text-gray-400">peak</div>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="bg-white rounded-xl border border-gray-200 p-8">
                <div className="flex flex-col items-center text-center">
                  <div className="w-14 h-14 bg-amber-50 rounded-full flex items-center justify-center mb-4">
                    <Clock size={28} className="text-amber-400" />
                  </div>
                  <h3 className="font-bold text-gray-900 text-lg mb-1">No missed arbs yet</h3>
                  <p className="text-sm text-gray-500 max-w-md mb-4">Missed arbs appear when an opportunity is detected and then disappears before you act. The tracker starts fresh each session and records up to 4 hours of history.</p>
                  <div className="bg-gray-50 rounded-lg p-3 text-xs text-gray-500">
                    <p className="font-medium text-gray-700 mb-1">How it works:</p>
                    <p>Every 30s scan compares current arbs to previous ones. When an arb vanishes, it gets logged here with its peak ROI and how long it was visible.</p>
                  </div>
                </div>
              </div>
            )
          ) : activeCategory === "Speed" ? (
            latencyLoading ? (
              <div className="bg-white h-64 rounded-xl border border-gray-200 flex flex-col items-center justify-center text-gray-400">
                <div className="w-8 h-8 border-4 border-red-100 border-t-red-600 rounded-full animate-spin mb-4"></div>
                <p className="font-medium">Detecting price divergences...</p>
                <p className="text-xs mt-1">Comparing Polymarket vs Kalshi in real-time</p>
              </div>
            ) : latencyAlerts.length > 0 ? (
              <div className="space-y-3">
                <div className="bg-gradient-to-r from-red-50 to-orange-50 border border-red-200 rounded-xl p-4 mb-4">
                  <div className="flex items-center gap-2 mb-1">
                    <Zap size={16} className="text-red-600" />
                    <span className="text-sm font-bold text-red-800">Latency Arbitrage — Speed Edge</span>
                  </div>
                  <p className="text-xs text-red-700">Polymarket reacts first to news. These markets show where Kalshi hasn{"'"}t caught up yet. Bigger divergence = bigger opportunity window.</p>
                </div>
                {latencyAlerts.map((alert: any, idx: number) => {
                  const urgencyColor = alert.confidence === "HIGH" ? "border-red-300 bg-red-50" : alert.confidence === "MEDIUM" ? "border-yellow-300 bg-yellow-50" : "border-gray-200 bg-white";
                  const badgeColor = alert.confidence === "HIGH" ? "bg-red-100 text-red-700" : alert.confidence === "MEDIUM" ? "bg-yellow-100 text-yellow-700" : "bg-gray-100 text-gray-600";
                  const barWidth = Math.min(100, Math.round(alert.divergence * 500));
                  return (
                    <div key={alert.id || idx} className={`rounded-xl border p-4 ${urgencyColor} transition-all hover:shadow-md`}>
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase ${badgeColor}`}>{alert.confidence}</span>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-100 text-blue-700">{alert.direction === "BUY_YES" ? "↑ BUY YES" : "↓ BUY NO"} on Kalshi</span>
                            <span className="text-[10px] text-gray-400">Match: {(alert.matchScore * 100).toFixed(0)}%</span>
                          </div>
                          <h3 className="font-bold text-gray-900 text-sm leading-snug mb-2 truncate">{alert.market}</h3>
                          <div className="flex items-center gap-4 text-xs">
                            <div className="flex items-center gap-1.5">
                              <span className="font-medium text-gray-500">Poly:</span>
                              <span className="font-bold text-gray-900 text-sm">{(alert.polyPrice * 100).toFixed(1)}%</span>
                            </div>
                            <div className="text-gray-300">→</div>
                            <div className="flex items-center gap-1.5">
                              <span className="font-medium text-gray-500">Kalshi:</span>
                              <span className="font-bold text-gray-900 text-sm">{(alert.kalshiPrice * 100).toFixed(1)}%</span>
                            </div>
                            <div className="flex items-center gap-1.5 ml-auto">
                              <span className="font-medium text-gray-500">Gap:</span>
                              <span className="font-bold text-red-600 text-sm">{(alert.divergence * 100).toFixed(1)}%</span>
                            </div>
                          </div>
                          <div className="mt-2 h-1.5 bg-gray-200 rounded-full overflow-hidden">
                            <div className="h-full bg-gradient-to-r from-red-500 to-orange-400 rounded-full transition-all" style={{ width: `${barWidth}%` }}></div>
                          </div>
                        </div>
                        <div className="flex flex-col gap-1.5 shrink-0">
                          <a href={alert.kalshiUrl} target="_blank" rel="noopener noreferrer" className="text-[11px] font-bold px-3 py-1.5 rounded-lg bg-gray-900 text-white hover:bg-gray-700 transition-colors text-center">Kalshi →</a>
                          <a href={alert.polyUrl} target="_blank" rel="noopener noreferrer" className="text-[11px] font-medium px-3 py-1.5 rounded-lg bg-white border border-gray-300 text-gray-700 hover:bg-gray-50 transition-colors text-center">Poly →</a>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="bg-white h-64 rounded-xl border border-gray-200 flex flex-col items-center justify-center text-gray-400">
                <Zap size={48} className="mb-4 opacity-20" />
                <p className="font-medium text-gray-500">No latency divergences detected right now.</p>
                <p className="text-sm mt-1">Polymarket and Kalshi prices are aligned. Check back when news breaks.</p>
              </div>
            )
          ) : activeCategory === "News" ? (
            <NewsFeed />
          ) : activeCategory === "Markets" ? (
            <PredictionMarketsTable />
          ) : activeCategory === "PolyScan" ? (
            <PolyScanSignals />
          ) : loading ? (
            <div className="bg-white h-64 rounded-xl border border-gray-200 flex flex-col items-center justify-center text-gray-400">
              <div className="w-8 h-8 border-4 border-blue-100 border-t-blue-600 rounded-full animate-spin mb-4"></div>
              <p className="font-medium">Scanning 18 sports across 6 platforms...</p>
              <p className="text-xs mt-1">Polymarket &middot; Kalshi &middot; Betfair &middot; AU Sportsbooks</p>
            </div>
          ) : filteredOpps.length > 0 ? (
            <ArbTable opportunities={filteredOpps} onSelect={setSelectedArb} />
          ) : (
            <div className="bg-white rounded-xl border border-gray-200 p-8">
              <div className="flex flex-col items-center text-center mb-6">
                <div className="w-14 h-14 bg-blue-50 rounded-full flex items-center justify-center mb-4">
                  <ShieldCheck size={28} className="text-blue-500" />
                </div>
                <h3 className="font-bold text-gray-900 text-lg mb-1">Scanner is running — no arbs right now</h3>
                <p className="text-sm text-gray-500 max-w-md">This is normal. Arbitrage windows open and close within minutes as odds shift across platforms. The scanner checks every 30 seconds and will surface opportunities the moment they appear.</p>
              </div>

              <div className="bg-gray-50 rounded-lg p-4 mb-5">
                <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">What{"'"}s being scanned right now</div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <div className="bg-white rounded-lg border border-gray-200 p-3 text-center">
                    <div className="text-lg font-bold text-gray-900">100+</div>
                    <div className="text-[11px] text-gray-500">Polymarket events</div>
                  </div>
                  <div className="bg-white rounded-lg border border-gray-200 p-3 text-center">
                    <div className="text-lg font-bold text-gray-900">100</div>
                    <div className="text-[11px] text-gray-500">Kalshi markets</div>
                  </div>
                  <div className="bg-white rounded-lg border border-gray-200 p-3 text-center">
                    <div className="text-lg font-bold text-gray-900">18</div>
                    <div className="text-[11px] text-gray-500">AU sports</div>
                  </div>
                  <div className="bg-white rounded-lg border border-gray-200 p-3 text-center">
                    <div className="text-lg font-bold text-gray-900">8+</div>
                    <div className="text-[11px] text-gray-500">Bookmakers</div>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-center gap-2 text-xs text-gray-400">
                <RefreshCw size={12} className="animate-spin" />
                <span>Auto-refreshing every 30 seconds</span>
                {lastUpdated && <span>· Last check: {lastUpdated.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span>}
              </div>
            </div>
          )}
        </div>
      </main>

      {selectedArb && <Calculator opportunity={selectedArb} onClose={() => setSelectedArb(null)} />}
    </div>
  );
}
