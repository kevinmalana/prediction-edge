"use client";

import { useEffect, useState } from "react";
import { ArbOpportunity } from "@/lib/types";
import { ArbTable } from "@/components/arb-table";
import { Calculator } from "@/components/calculator";
import { NewsFeed } from "@/components/news-feed";
import { PredictionMarketsTable } from "@/components/prediction-markets-table";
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
} from "lucide-react";

const CATEGORIES = [
  { id: "All", label: "All Sports", icon: LayoutGrid },
  { id: "Markets", label: "Prediction Markets", icon: LayoutGrid },
  { id: "NBA", label: "NBA", icon: Dribbble },
  { id: "Politics", label: "Politics", icon: Banknote },
  { id: "NFL", label: "NFL", icon: Trophy },
  { id: "UFC", label: "UFC / MMA", icon: Swords },
  { id: "Tennis", label: "Tennis", icon: Activity },
  { id: "Cricket", label: "Cricket", icon: Target },
  { id: "News", label: "News", icon: Newspaper },
];

export default function Home() {
  const [opportunities, setOpportunities] = useState<ArbOpportunity[]>([]);
  const [filteredOpps, setFilteredOpps] = useState<ArbOpportunity[]>([]);
  const [selectedArb, setSelectedArb] = useState<ArbOpportunity | null>(null);
  const [activeCategory, setActiveCategory] = useState("All");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/arbs")
      .then((res) => res.json())
      .then((data) => {
        const opps = Array.isArray(data) ? data : [];
        setOpportunities(opps);
        setFilteredOpps(opps);
      })
      .catch(() => {
        setOpportunities([]);
        setFilteredOpps([]);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (activeCategory === "All" || activeCategory === "News" || activeCategory === "Markets") {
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
          </div>

          <div className="flex items-center gap-4 text-sm font-medium text-gray-500">
            <div className="hidden md:flex items-center gap-2 px-3 py-1.5 bg-green-50 text-green-700 rounded-full border border-green-100">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-green-500"></span>
              </span>
              Live Scanner
            </div>
            <button className="text-gray-900 hover:text-blue-600 transition-colors">Log In</button>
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
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm relative overflow-hidden group hover:border-blue-200 transition-all">
            <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-20 transition-opacity">
              <Target size={60} />
            </div>
            <div className="text-sm font-medium text-gray-500 mb-1">Total Active Opportunities</div>
            <div className="text-4xl font-extrabold text-gray-900 tracking-tight">{opportunities.length}</div>
            <div className="text-xs text-green-600 mt-2 flex items-center gap-1 font-medium">
              <ArrowUpRight size={14} strokeWidth={3} /> +{opportunities.filter((o) => o.roi > 0.03).length} High Value
            </div>
          </div>

          <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm relative overflow-hidden group hover:border-green-200 transition-all">
            <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-20 transition-opacity text-green-600">
              <Zap size={60} />
            </div>
            <div className="text-sm font-medium text-gray-500 mb-1">Highest ROI Available</div>
            <div className="text-4xl font-extrabold text-green-600 tracking-tight">
              {opportunities.length > 0 ? `${(Math.max(...opportunities.map((o) => o.roi)) * 100).toFixed(2)}%` : "0.00%"}
            </div>
            <div className="text-xs text-gray-400 mt-2 font-medium">Net return after friction</div>
          </div>

          <div className="bg-gradient-to-br from-gray-900 to-gray-800 p-6 rounded-xl border border-gray-800 shadow-lg text-white relative overflow-hidden">
            <div className="relative z-10">
              <div className="flex items-center gap-2 mb-2">
                <span className="bg-blue-600 text-white text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider">New</span>
                <div className="text-sm font-medium text-gray-300">Multi-Market Feed</div>
              </div>
              <div className="text-xl font-bold mb-4 leading-tight">Prediction + Sportsbook opportunities in one flow.</div>
              <button className="bg-white text-gray-900 text-xs font-bold px-4 py-2 rounded hover:bg-gray-100 transition-colors flex items-center gap-2">
                Connect Books <ArrowUpRight size={14} />
              </button>
            </div>
            <Activity className="absolute right-[-10px] bottom-[-10px] text-white/5 rotate-12" size={120} />
          </div>
        </div>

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
              <div className="text-sm text-gray-500">
                Found <span className="font-bold text-gray-900">{filteredOpps.length}</span> results
              </div>
            )}
          </div>

          {activeCategory === "News" ? (
            <NewsFeed />
          ) : activeCategory === "Markets" ? (
            <PredictionMarketsTable />
          ) : loading ? (
            <div className="bg-white h-64 rounded-xl border border-gray-200 flex flex-col items-center justify-center text-gray-400">
              <div className="w-8 h-8 border-4 border-blue-100 border-t-blue-600 rounded-full animate-spin mb-4"></div>
              <p className="font-medium">Scanning {activeCategory} markets...</p>
            </div>
          ) : filteredOpps.length > 0 ? (
            <ArbTable opportunities={filteredOpps} onSelect={setSelectedArb} />
          ) : (
            <div className="bg-white h-64 rounded-xl border border-gray-200 flex flex-col items-center justify-center text-gray-400">
              <Trophy size={48} className="mb-4 opacity-20" />
              <p className="font-medium text-gray-500">No {activeCategory} arbs found right now.</p>
              <p className="text-sm mt-1">Try switching to "All" or check back later.</p>
            </div>
          )}
        </div>
      </main>

      {selectedArb && <Calculator opportunity={selectedArb} onClose={() => setSelectedArb(null)} />}
    </div>
  );
}
