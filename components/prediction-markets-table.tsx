"use client";

import { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";

type MarketRow = {
  id: string;
  source: "Polymarket" | "Manifold" | "Kalshi";
  title: string;
  category: string;
  probability: number;
  decimalOdds: number;
  liquidityScore: number;
  trendingScore: number;
  link: string;
  tag: "Top" | "Trending";
};

export function PredictionMarketsTable() {
  const [rows, setRows] = useState<MarketRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/markets")
      .then((r) => r.json())
      .then((data) => setRows(Array.isArray(data) ? data : []))
      .catch(() => setRows([]))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="bg-white rounded-xl border border-gray-200 p-8 text-center text-gray-500">Loading prediction markets...</div>;
  }

  if (!rows.length) {
    return <div className="bg-white rounded-xl border border-gray-200 p-8 text-center text-gray-500">No markets available right now.</div>;
  }

  return (
    <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 font-semibold text-xs uppercase">
            <tr>
              <th className="px-4 py-3">Market</th>
              <th className="px-4 py-3">Source</th>
              <th className="px-4 py-3 text-right">Prob</th>
              <th className="px-4 py-3 text-right">Odds</th>
              <th className="px-4 py-3">Tag</th>
              <th className="px-4 py-3 text-right">Open</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((r) => (
              <tr key={r.id} className="hover:bg-gray-50/80">
                <td className="px-4 py-3">
                  <div className="font-semibold text-gray-900 line-clamp-2">{r.title}</div>
                  <div className="text-xs text-gray-500 mt-0.5">{r.category}</div>
                </td>
                <td className="px-4 py-3 text-gray-700">{r.source}</td>
                <td className="px-4 py-3 text-right font-mono">{(r.probability * 100).toFixed(1)}%</td>
                <td className="px-4 py-3 text-right font-mono">{r.decimalOdds.toFixed(2)}</td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-0.5 rounded text-xs font-semibold ${r.tag === "Top" ? "bg-blue-50 text-blue-700" : "bg-amber-50 text-amber-700"}`}>
                    {r.tag}
                  </span>
                </td>
                <td className="px-4 py-3 text-right">
                  <a href={r.link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-700 font-medium">
                    Link <ExternalLink size={14} />
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
