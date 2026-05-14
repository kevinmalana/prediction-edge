"use client";

import { useEffect, useState, useCallback } from "react";
import { ArbOpportunity } from "@/lib/types";
import { ArbTable } from "@/components/arb-table";
import { Calculator } from "@/components/calculator";
import { NewsFeed } from "@/components/news-feed";
import { PredictionMarketsTable } from "@/components/prediction-markets-table";
import {
  Zap,
  RefreshCw,
  TrendingUp,
  ShieldQuestion,
  Trophy,
  Newspaper,
  LayoutGrid,
} from "lucide-react";

// Simplified tabs — each maps to a clear user intent
const TABS = [
  { id: "All", label: "All Edges", icon: LayoutGrid, description: "Everything we found" },
  { id: "NEH", label: "Nothing Happens", icon: ShieldQuestion, description: "Buy NO on events that probably won't happen" },
  { id: "Sports", label: "Sports", icon: Trophy, description: "AU bookmaker odds" },
  { id: "Prediction", label: "Markets", icon: TrendingUp, description: "Raw prediction market data" },
  { id: "News", label: "News", icon: Newspaper, description: "Sports news" },
];

const REFRESH_INTERVAL = 30_000;

export default function Home() {
  const [opportunities, setOpportunities] = useState<ArbOpportunity[]>([]);
  const [filteredOpps, setFilteredOpps] = useState<ArbOpportunity[]>([]);
  const [selectedArb, setSelectedArb] = useState<ArbOpportunity | null>(null);
  const [activeTab, setActiveTab] = useState("All");
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [platformStatus, setPlatformStatus] = useState<any[]>([]);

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

  useEffect(() => {
    const interval = setInterval(() => fetchData(true), REFRESH_INTERVAL);
    return () => clearInterval(interval);
  }, [fetchData]);

  // Fetch platform status on load
  useEffect(() => {
    fetch("/api/arbs?type=status")
      .then((res) => res.json())
      .then((data) => setPlatformStatus(Array.isArray(data) ? data : []))
      .catch(() => {});
  }, []);

  // Filter opportunities based on active tab
  useEffect(() => {
    switch (activeTab) {
      case "All":
        setFilteredOpps(opportunities);
        break;
      case "NEH":
        setFilteredOpps(opportunities.filter((o) => o.arbSource === "nothing_happens"));
        break;
      case "Sports":
        setFilteredOpps(opportunities.filter((o) =>
          o.event.category.toLowerCase().includes("afl") ||
          o.event.category.toLowerCase().includes("nrl") ||
          o.event.category.toLowerCase().includes("nba") ||
          o.event.category.toLowerCase().includes("nfl") ||
          o.event.category.toLowerCase().includes("soccer") ||
          o.event.category.toLowerCase().includes("cricket") ||
          o.event.category.toLowerCase().includes("tennis") ||
          o.event.category.toLowerCase().includes("ufc") ||
          o.arbSource === "book_vs_book"
        ));
        break;
      default:
        setFilteredOpps(opportunities);
    }
  }, [activeTab, opportunities]);

  // Group opportunities by type for the summary
  const nehCount = opportunities.filter((o) => o.arbSource === "nothing_happens").length;
  const edgeCount = opportunities.filter((o) => o.arbSource === "poly_vs_book").length;
  const bundleCount = opportunities.filter((o) => o.arbSource === "bundle").length;
  const bestRoi = opportunities.length > 0 ? Math.max(...opportunities.map((o) => o.roi)) : 0;

  return (
    <div className="min-h-screen bg-gray-50 font-sans text-gray-900 selection:bg-blue-100 pb-20">
      {/* ── Header ── */}
      <header className="bg-white border-b border-gray-200 sticky top-0 z-40 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 bg-blue-600 rounded-lg flex items-center justify-center text-white">
              <Zap size={16} fill="currentColor" />
            </div>
            <span className="text-lg font-bold tracking-tight">
              Prediction<span className="text-blue-600">Edge</span>
            </span>
          </div>

          <div className="flex items-center gap-3">
            {lastUpdated && (
              <span className="text-[11px] text-gray-400 hidden sm:block">
                Updated {lastUpdated.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
              </span>
            )}
            <button
              onClick={() => fetchData(true)}
              disabled={refreshing}
              className="p-1.5 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-full transition-all disabled:opacity-50"
              title="Refresh"
            >
              <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} />
            </button>
          </div>
        </div>

        {/* ── Tab bar ── */}
        <div className="border-t border-gray-100 overflow-x-auto no-scrollbar">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <nav className="flex gap-1 h-11 items-center">
              {TABS.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    title={tab.description}
                    className={`
                      flex items-center gap-1.5 px-3 h-8 rounded-full text-sm font-medium whitespace-nowrap transition-all
                      ${isActive
                        ? "bg-blue-600 text-white shadow-sm"
                        : "text-gray-500 hover:bg-gray-100 hover:text-gray-900"
                      }
                    `}
                  >
                    <Icon size={14} className={isActive ? "text-white" : "text-gray-400"} />
                    {tab.label}
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">

        {/* ── Quick summary ── */}
        {!loading && opportunities.length > 0 && (
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span className="font-semibold text-gray-700">{opportunities.length} opportunities found</span>
            <span className="text-gray-300">·</span>
            {nehCount > 0 && (
              <>
                <span className="text-amber-700 font-medium">{nehCount} "Nothing Happens"</span>
                <span className="text-gray-300">·</span>
              </>
            )}
            {edgeCount > 0 && (
              <>
                <span className="text-cyan-700 font-medium">{edgeCount} market edges</span>
                <span className="text-gray-300">·</span>
              </>
            )}
            {bundleCount > 0 && (
              <>
                <span className="text-purple-700 font-medium">{bundleCount} bundles</span>
                <span className="text-gray-300">·</span>
              </>
            )}
            <span className="text-green-700 font-medium">Best ROI: {(bestRoi * 100).toFixed(1)}%</span>
          </div>
        )}

        {/* ── Platform status ── */}
        {platformStatus.length > 0 && (
          <div className="flex items-center gap-3 flex-wrap text-xs">
            <span className="text-gray-400 font-medium uppercase tracking-wider">APIs:</span>
            {platformStatus.map((p: any) => (
              <span key={p.name} className="flex items-center gap-1.5">
                <span className={`h-1.5 w-1.5 rounded-full ${p.status === "online" ? "bg-green-500" : p.status === "not_configured" ? "bg-yellow-400" : "bg-red-500"}`} />
                <span className={`font-medium ${p.status === "online" ? "text-gray-700" : "text-gray-400"}`}>
                  {p.name}
                </span>
                {p.markets !== undefined && p.status === "online" && (
                  <span className="text-gray-400">({p.markets})</span>
                )}
                {p.latencyMs !== undefined && p.status === "online" && (
                  <span className="text-gray-300">{p.latencyMs}ms</span>
                )}
              </span>
            ))}
          </div>
        )}

        {/* ── Explanation banner for active tab ── */}
        {activeTab === "NEH" && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl px-5 py-4">
            <h3 className="font-bold text-amber-900 text-sm mb-1">🎯 Nothing Ever Happens</h3>
            <p className="text-xs text-amber-800 leading-relaxed">
              Polymarket markets open 60+ days where YES is priced above 70¢. History shows these resolve <strong>NO 73.5% of the time</strong> — people overestimate dramatic events. Buy NO, wait, collect.
            </p>
          </div>
        )}

        {activeTab === "All" && (
          <div className="bg-blue-50 border border-blue-200 rounded-xl px-5 py-4">
            <h3 className="font-bold text-blue-900 text-sm mb-1">What am I looking at?</h3>
            <p className="text-xs text-blue-800 leading-relaxed">
              Each card below is a bet where the math says you have an edge. Click any row to see the exact bet to place, how much to stake, and the expected profit. <strong>Green = high confidence, Yellow = medium, Red = low.</strong>
            </p>
          </div>
        )}

        {/* ── Main content ── */}
        <div className="space-y-4">
          {activeTab === "News" ? (
            <NewsFeed />
          ) : activeTab === "Prediction" ? (
            <PredictionMarketsTable />
          ) : loading ? (
            <div className="bg-white h-48 rounded-xl border border-gray-200 flex flex-col items-center justify-center text-gray-400">
              <div className="w-6 h-6 border-2 border-blue-100 border-t-blue-600 rounded-full animate-spin mb-3"></div>
              <p className="text-sm font-medium">Scanning markets...</p>
            </div>
          ) : filteredOpps.length > 0 ? (
            <ArbTable opportunities={filteredOpps} onSelect={setSelectedArb} />
          ) : (
            <div className="bg-white rounded-xl border border-gray-200 p-10 text-center">
              <div className="w-12 h-12 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4">
                <Zap size={24} className="text-gray-300" />
              </div>
              <h3 className="font-bold text-gray-700 mb-1">No opportunities in this category right now</h3>
              <p className="text-sm text-gray-400 max-w-md mx-auto">
                {activeTab === "NEH"
                  ? "We need Polymarket markets with 60+ days to close and YES above 70¢. Check back as new markets open."
                  : "The scanner runs every 30 seconds. Opportunities appear and disappear quickly — check back soon."
                }
              </p>
            </div>
          )}
        </div>
      </main>

      {selectedArb && <Calculator opportunity={selectedArb} onClose={() => setSelectedArb(null)} />}
    </div>
  );
}
