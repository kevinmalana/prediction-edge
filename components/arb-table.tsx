"use client";

import { ArbOpportunity } from "@/lib/types";
import { formatPercent } from "@/lib/utils";
import { ArrowRight, Clock, Shield, Zap, Package } from "lucide-react";
import { motion } from "framer-motion";
import Image from "next/image";

interface ArbTableProps {
  opportunities: ArbOpportunity[];
  onSelect: (opp: ArbOpportunity) => void;
}

const getBookieLogo = (bookmaker?: string) => {
  const b = (bookmaker || "").toLowerCase();
  if (b.includes("polymarket")) return "/logos/polymarket.svg";
  if (b.includes("draftkings")) return "/logos/draftkings.svg";
  if (b.includes("fanduel")) return "/logos/fanduel.svg";
  if (b.includes("mgm")) return "/logos/mgm.svg";
  return "/logos/generic.svg";
};

const getArbTypeBadge = (arbSource?: string) => {
  switch (arbSource) {
    case "bundle":
      return { label: "BUNDLE", color: "bg-purple-100 text-purple-700 border-purple-200", icon: Package };
    case "betfair_vs_book":
      return { label: "BETFAIR", color: "bg-orange-100 text-orange-700 border-orange-200", icon: Zap };
    case "pred_vs_pred":
      return { label: "PRED", color: "bg-blue-100 text-blue-700 border-blue-200", icon: Shield };
    case "book_vs_book":
      return { label: "BOOK", color: "bg-green-100 text-green-700 border-green-200", icon: Shield };
    case "poly_vs_book":
      return { label: "EDGE", color: "bg-cyan-100 text-cyan-700 border-cyan-200", icon: Zap };
    case "nothing_happens":
      return { label: "NEH", color: "bg-amber-100 text-amber-700 border-amber-200", icon: Shield };
    default:
      return { label: "LISTING", color: "bg-gray-100 text-gray-600 border-gray-200", icon: Shield };
  }
};

export function ArbTable({ opportunities, onSelect }: ArbTableProps) {
  // Helper for conditional styling of ROI
  const getRoiColor = (roi: number) => {
    if (roi > 0.05) return "bg-green-50 text-green-700 border-green-200"; // High value
    if (roi > 0.02) return "bg-blue-50 text-blue-700 border-blue-100";   // Good value
    return "bg-gray-50 text-gray-600 border-gray-200";                  // Standard
  };

  const getConfidence = (riskScore: number) => {
    if (riskScore <= 3) return "High";
    if (riskScore <= 6) return "Medium";
    return "Low";
  };

  const getConfidenceStyle = (riskScore: number) => {
    if (riskScore <= 3) return "bg-emerald-100 text-emerald-800 border-emerald-200";
    if (riskScore <= 6) return "bg-amber-100 text-amber-800 border-amber-200";
    return "bg-rose-100 text-rose-800 border-rose-200";
  };

  return (
    <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm border-collapse">
          {/* Header */}
          <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 font-semibold text-xs uppercase tracking-wider">
            <tr>
              <th className="px-6 py-4 w-1/3">Event</th>
              <th className="px-6 py-4 w-1/4 text-center">Market A</th>
              <th className="px-6 py-4 w-1/4 text-center">Market B</th>
              <th className="px-6 py-4 w-1/6 text-center">Edge</th>
              <th className="px-4 py-4 w-16"></th>
            </tr>
          </thead>
          
          <tbody className="divide-y divide-gray-100 bg-white">
            {opportunities.map((opp, idx) => {
              const badge = getArbTypeBadge(opp.arbSource);
              const BadgeIcon = badge.icon;

              return (
                <motion.tr
                  key={opp.id}
                  initial={{ opacity: 0, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: idx * 0.03 }}
                  className="hover:bg-blue-50/20 transition-colors group cursor-pointer"
                  onClick={() => onSelect(opp)}
                >
                  <td className="px-6 py-4 align-middle">
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center gap-2 text-xs font-medium text-gray-400 flex-wrap">
                        {/* Arb type badge */}
                        <span className={`flex items-center gap-1 uppercase tracking-wide text-[10px] px-2 py-0.5 rounded border font-bold ${badge.color}`}>
                          <BadgeIcon size={10} />
                          {badge.label}
                        </span>
                        <span className="uppercase tracking-wide text-[10px] bg-gray-100 px-2 py-0.5 rounded border border-gray-200">
                          {opp.event.category}
                        </span>
                        <span className="flex items-center gap-1">
                          <Clock size={12} />
                          {new Date(opp.event.startTime).toLocaleDateString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                        </span>
                        {opp.liquidity !== undefined && opp.liquidity > 0 && (
                          <span className="text-[10px] bg-yellow-50 text-yellow-700 px-1.5 py-0.5 rounded border border-yellow-200">
                            ${opp.liquidity >= 1000 ? `${(opp.liquidity / 1000).toFixed(0)}K` : opp.liquidity.toFixed(0)} liq
                          </span>
                        )}
                      </div>
                      <div className="font-bold text-gray-900 text-base leading-snug group-hover:text-blue-700 transition-colors">
                        {opp.event.name}
                      </div>
                    </div>
                  </td>

                {/* Market A (Button Style) */}
                <td className="px-4 py-4 align-middle">
                  <div className="flex flex-col items-center gap-2">
                    <div className="flex items-center gap-1.5 opacity-80">
                      <Image 
                        src={getBookieLogo(opp.sideA.bookmaker)} 
                        alt={opp.sideA.bookmaker || "Market A"} 
                        width={16} 
                        height={16} 
                        className="rounded-full"
                      />
                      <span className="text-xs font-medium text-gray-500">{opp.sideA.bookmaker || "Unknown"}</span>
                    </div>
                    
                    <div className="w-full max-w-[140px] bg-white border border-gray-200 hover:border-blue-300 hover:shadow-sm rounded-lg p-2 transition-all flex flex-col items-center justify-center cursor-pointer relative overflow-hidden group/btn">
                      <div className="absolute inset-0 bg-blue-50 opacity-0 group-hover/btn:opacity-100 transition-opacity" />
                      <div className="relative z-10 flex flex-col items-center">
                        <span className="text-xs text-gray-500 font-medium mb-0.5 line-clamp-1 text-center w-full px-1">{opp.sideA.label}</span>
                        <span className="text-lg font-bold text-gray-900 tabular-nums tracking-tight">
                           {opp.sideA.decimalOdds === 0 ? 'N/A' : opp.sideA.decimalOdds.toFixed(2)}
                        </span>
                      </div>
                    </div>
                  </div>
                </td>

                {/* Market B (Button Style) */}
                <td className="px-4 py-4 align-middle">
                  <div className="flex flex-col items-center gap-2">
                     <div className="flex items-center gap-1.5 opacity-80">
                      <Image 
                        src={getBookieLogo(opp.sideB.bookmaker)} 
                        alt={opp.sideB.bookmaker || "Market B"} 
                        width={16} 
                        height={16} 
                        className="rounded-full"
                      />
                      <span className="text-xs font-medium text-gray-500">{opp.sideB.bookmaker || "Unknown"}</span>
                    </div>

                    <div className="w-full max-w-[140px] bg-white border border-gray-200 hover:border-blue-300 hover:shadow-sm rounded-lg p-2 transition-all flex flex-col items-center justify-center cursor-pointer relative overflow-hidden group/btn">
                       <div className="absolute inset-0 bg-purple-50 opacity-0 group-hover/btn:opacity-100 transition-opacity" />
                       <div className="relative z-10 flex flex-col items-center">
                        <span className="text-xs text-gray-500 font-medium mb-0.5 line-clamp-1 text-center w-full px-1">{opp.sideB.label}</span>
                        <span className="text-lg font-bold text-gray-900 tabular-nums tracking-tight">
                          {opp.sideB.decimalOdds === 0 ? 'N/A' : opp.sideB.decimalOdds.toFixed(2)}
                        </span>
                      </div>
                    </div>
                  </div>
                </td>

                {/* ROI / Edge */}
                <td className="px-6 py-4 align-middle text-center">
                  <div className={`inline-flex flex-col items-center justify-center w-24 h-16 rounded-xl border ${getRoiColor(opp.roi)} shadow-sm`}>
                    <div className="text-[10px] font-bold uppercase tracking-wider opacity-70">ROI</div>
                    <div className="text-lg font-bold tracking-tight leading-tight">{formatPercent(opp.roi)}</div>
                    <div className={`mt-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded-full border ${getConfidenceStyle(opp.riskScore)}`}>
                      {getConfidence(opp.riskScore)}
                    </div>
                  </div>
                </td>

                {/* Action Icon */}
                  <td className="px-4 py-4 align-middle text-right">
                    <div className="w-8 h-8 rounded-full bg-gray-50 flex items-center justify-center text-gray-400 group-hover:bg-blue-600 group-hover:text-white transition-all">
                      <ArrowRight size={16} />
                    </div>
                  </td>
                </motion.tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
