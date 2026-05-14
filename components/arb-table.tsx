"use client";

import { ArbOpportunity } from "@/lib/types";
import { formatPercent } from "@/lib/utils";
import { ArrowRight, Clock, Package, Zap, ShieldQuestion } from "lucide-react";
import { motion } from "framer-motion";

interface ArbTableProps {
  opportunities: ArbOpportunity[];
  onSelect: (opp: ArbOpportunity) => void;
}

const BADGE_CONFIG: Record<string, { label: string; color: string; icon: typeof Package }> = {
  nothing_happens: { label: "NOTHING HAPPENS", color: "bg-amber-100 text-amber-800 border-amber-200", icon: ShieldQuestion },
  poly_vs_book: { label: "MARKET EDGE", color: "bg-cyan-100 text-cyan-800 border-cyan-200", icon: Zap },
  bundle: { label: "BUNDLE", color: "bg-purple-100 text-purple-800 border-purple-200", icon: Package },
  betfair_vs_book: { label: "BETFAIR", color: "bg-orange-100 text-orange-800 border-orange-200", icon: Zap },
  pred_vs_pred: { label: "PRED ARB", color: "bg-blue-100 text-blue-800 border-blue-200", icon: Zap },
  book_vs_book: { label: "SPORTS ARB", color: "bg-green-100 text-green-800 border-green-200", icon: Zap },
};

const getBadge = (arbSource?: string) =>
  BADGE_CONFIG[arbSource || ""] || { label: "LISTING", color: "bg-gray-100 text-gray-600 border-gray-200", icon: Clock };

const getRiskLabel = (riskScore: number) => {
  if (riskScore <= 3) return { text: "High confidence", color: "text-emerald-700 bg-emerald-50 border-emerald-200" };
  if (riskScore <= 6) return { text: "Medium confidence", color: "text-amber-700 bg-amber-50 border-amber-200" };
  return { text: "Low confidence", color: "text-rose-700 bg-rose-50 border-rose-200" };
};

export function ArbTable({ opportunities, onSelect }: ArbTableProps) {
  const getRoiColor = (roi: number) => {
    if (roi > 0.10) return "text-green-600";
    if (roi > 0.03) return "text-green-500";
    return "text-gray-600";
  };

  return (
    <div className="space-y-2">
      {opportunities.map((opp, idx) => {
        const badge = getBadge(opp.arbSource);
        const BadgeIcon = badge.icon;
        const risk = getRiskLabel(opp.riskScore);
        const daysToClose = opp.event.endTime
          ? Math.round((new Date(opp.event.endTime).getTime() - Date.now()) / (1000 * 60 * 60 * 24))
          : null;

        return (
          <motion.div
            key={opp.id}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: idx * 0.02 }}
            onClick={() => onSelect(opp)}
            className="bg-white border border-gray-200 rounded-xl p-4 hover:border-blue-300 hover:shadow-md transition-all cursor-pointer group"
          >
            {/* Top row: badge + category + time */}
            <div className="flex items-center gap-2 mb-2 flex-wrap">
              <span className={`flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded border uppercase ${badge.color}`}>
                <BadgeIcon size={10} />
                {badge.label}
              </span>
              {opp.event.category && (
                <span className="text-[10px] text-gray-500 bg-gray-100 px-2 py-0.5 rounded">
                  {opp.event.category.replace(/·.*/, "").trim()}
                </span>
              )}
              {daysToClose !== null && daysToClose > 0 && (
                <span className="text-[10px] text-gray-400 flex items-center gap-1">
                  <Clock size={10} />
                  {daysToClose}d left
                </span>
              )}
              {opp.liquidity !== undefined && opp.liquidity > 0 && (
                <span className="text-[10px] text-gray-400">
                  ${opp.liquidity >= 1000 ? `${(opp.liquidity / 1000).toFixed(0)}K liquidity` : `${opp.liquidity.toFixed(0)} liquidity`}
                </span>
              )}
            </div>

            {/* Event name */}
            <h3 className="font-bold text-gray-900 text-[15px] leading-snug mb-3 group-hover:text-blue-700 transition-colors">
              {opp.event.name}
            </h3>

            {/* Action row */}
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-4 flex-1 min-w-0">
                {/* What to do */}
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold text-gray-800 truncate">
                    {opp.sideA.label}
                  </div>
                  <div className="text-xs text-gray-400 truncate mt-0.5">
                    vs {opp.sideB.label}
                  </div>
                </div>

                {/* Confidence */}
                <span className={`text-[10px] font-semibold px-2 py-1 rounded border ${risk.color} whitespace-nowrap`}>
                  {risk.text}
                </span>
              </div>

              {/* ROI */}
              <div className="flex items-center gap-3 shrink-0">
                <div className="text-right">
                  <div className={`text-xl font-extrabold ${getRoiColor(opp.roi)} tabular-nums`}>
                    +{(opp.roi * 100).toFixed(1)}%
                  </div>
                  <div className="text-[10px] text-gray-400 font-medium">expected edge</div>
                </div>
                <div className="w-7 h-7 rounded-full bg-gray-100 flex items-center justify-center text-gray-400 group-hover:bg-blue-600 group-hover:text-white transition-all">
                  <ArrowRight size={14} />
                </div>
              </div>
            </div>
          </motion.div>
        );
      })}
    </div>
  );
}
