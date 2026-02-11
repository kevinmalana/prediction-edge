"use client";

import { ArbOpportunity } from "@/lib/types";
import { formatCurrency, formatPercent } from "@/lib/utils";
import { useState } from "react";
import { X, ExternalLink, Info } from "lucide-react";

interface CalculatorProps {
  opportunity: ArbOpportunity;
  onClose: () => void;
}

export function Calculator({ opportunity, onClose }: CalculatorProps) {
  const [stake, setStake] = useState(100);

  const profit = stake * opportunity.roi;
  const canCalculate = opportunity.sideA.decimalOdds > 0 && opportunity.sideB.decimalOdds > 0;
  const confidence = opportunity.riskScore <= 3 ? 'High' : opportunity.riskScore <= 6 ? 'Medium' : 'Low';
  const isTriArb = opportunity.event.category.toLowerCase().includes('tri-arb');
  const gradeMatch = opportunity.event.category.match(/grade\s*([abc])/i);
  const grade = gradeMatch ? gradeMatch[1].toUpperCase() : "N/A";
  const confidenceReason =
    confidence === "High"
      ? "Tighter pricing alignment and lower mismatch risk."
      : confidence === "Medium"
      ? "Tradable setup, but with moderate execution/slippage uncertainty."
      : "Higher mismatch/execution risk; treat sizing conservatively.";

  const stakeA = canCalculate
    ? (stake * (1 / opportunity.sideA.decimalOdds)) /
      ((1 / opportunity.sideA.decimalOdds) + (1 / opportunity.sideB.decimalOdds))
    : 0;
  const stakeB = canCalculate ? stake - stakeA : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg overflow-hidden animate-in fade-in zoom-in duration-200">
        
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-gray-100">
          <div>
            <h3 className="text-lg font-bold text-gray-900">{opportunity.event.name}</h3>
            <div className="text-xs text-gray-500 mt-1 flex items-center gap-2 flex-wrap">
              <span className="bg-blue-50 text-blue-700 px-2 py-0.5 rounded font-medium">{opportunity.type}</span>
              <span className="bg-gray-100 text-gray-700 px-2 py-0.5 rounded font-medium">Confidence: {confidence}</span>
              <span>{new Date(opportunity.event.startTime).toLocaleString()}</span>
            </div>
          </div>
          <button onClick={onClose} className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-full transition-colors">
            <X size={20} />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-6">
          
          {/* Bet Slip Action */}
          <div className="grid grid-cols-2 gap-4">
             <a 
               href={opportunity.event.polymarketUrl} 
               target="_blank" 
               rel="noopener noreferrer"
               className="flex flex-col items-center justify-center p-4 rounded-xl border-2 border-blue-50 hover:border-blue-500 hover:bg-blue-50 transition-all group text-center"
             >
                <div className="text-xs font-bold text-gray-500 uppercase mb-1">Market A</div>
                <div className="font-bold text-blue-700 text-lg mb-1">{opportunity.sideA.bookmaker}</div>
                <div className="text-sm text-gray-600 mb-2">{opportunity.sideA.label}</div>
                <div className="text-2xl font-extrabold text-gray-900 mb-3">{opportunity.sideA.decimalOdds === 0 ? 'N/A' : opportunity.sideA.decimalOdds.toFixed(2)}</div>
                <div className="flex items-center gap-1 text-xs font-bold text-blue-600 group-hover:underline">
                  Visit Market <ExternalLink size={12} />
                </div>
             </a>

             <a 
               href={opportunity.event.sportsbookUrl} 
               target="_blank" 
               rel="noopener noreferrer"
               className="flex flex-col items-center justify-center p-4 rounded-xl border-2 border-purple-50 hover:border-purple-500 hover:bg-purple-50 transition-all group text-center"
             >
                <div className="text-xs font-bold text-gray-500 uppercase mb-1">Market B</div>
                <div className="font-bold text-purple-700 text-lg mb-1">{opportunity.sideB.bookmaker}</div>
                <div className="text-sm text-gray-600 mb-2">{opportunity.sideB.label}</div>
                <div className="text-2xl font-extrabold text-gray-900 mb-3">{opportunity.sideB.decimalOdds === 0 ? 'N/A' : opportunity.sideB.decimalOdds.toFixed(2)}</div>
                <div className="flex items-center gap-1 text-xs font-bold text-purple-600 group-hover:underline">
                  Visit Market <ExternalLink size={12} />
                </div>
             </a>
          </div>

          {/* Execution Plan (Tri-Arb) */}
          {isTriArb && (
            <div className="bg-amber-50 border border-amber-200 p-4 rounded-xl space-y-2">
              <div className="text-sm font-bold text-amber-900">3-Leg Execution Plan</div>
              <div className="text-xs text-amber-800">1) Execute <span className="font-semibold">{opportunity.sideA.label}</span></div>
              <div className="text-xs text-amber-800">2) Execute <span className="font-semibold">{opportunity.sideB.label}</span></div>
              <div className="text-xs text-amber-800">3) Open sportsbook hedge via <span className="font-semibold">Visit Market</span></div>
            </div>
          )}

          {/* Explainability */}
          <div className="bg-slate-50 border border-slate-200 p-4 rounded-xl space-y-2">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Info size={14} />
              Why this opportunity was ranked
            </div>
            <div className="text-xs text-slate-700">Grade: <span className="font-semibold">{grade}</span> · Confidence: <span className="font-semibold">{confidence}</span></div>
            <ul className="text-xs text-slate-700 list-disc pl-4 space-y-1">
              <li>Net ROI after friction model: <span className="font-semibold">{formatPercent(opportunity.roi)}</span></li>
              <li>Arb margin (negative is better): <span className="font-semibold">{opportunity.margin.toFixed(4)}</span></li>
              <li>{confidenceReason}</li>
              {isTriArb && <li>Tri-arb path includes extra execution friction due to 3-leg coordination.</li>}
            </ul>
          </div>

          {/* Calculator Section - Optional view for users to see the math */}
          <div className="bg-gray-50 p-4 rounded-xl space-y-4">
            <div className="flex items-center justify-between">
              <label className="text-sm font-medium text-gray-700">Theoretical Wager</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">$</span>
                <input
                  type="number"
                  value={stake}
                  onChange={(e) => setStake(Number(e.target.value))}
                  className="w-32 pl-6 pr-3 py-1.5 text-right font-mono font-bold text-gray-900 bg-white border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                />
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-gray-200">
               <div className="flex justify-between text-sm">
                 <span className="text-gray-500">Buy on {opportunity.sideA.bookmaker}</span>
                 <span className="font-mono font-bold text-gray-900">{canCalculate ? formatCurrency(stakeA) : 'N/A'}</span>
               </div>
               <div className="flex justify-between text-sm">
                 <span className="text-gray-500">Bet on {opportunity.sideB.bookmaker}</span>
                 <span className="font-mono font-bold text-gray-900">{canCalculate ? formatCurrency(stakeB) : 'N/A'}</span>
               </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-gray-200">
              <span className="font-bold text-gray-900">Projected Outcome</span>
              <span className={`font-mono font-bold text-lg ${profit > 0 ? 'text-green-600' : 'text-red-500'}`}>
                {canCalculate ? formatCurrency(profit) : 'N/A'}
              </span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="bg-gray-50 px-6 py-4 border-t border-gray-100 text-xs text-center text-gray-500">
          Links open external sites. PredictionEdge does not handle funds.
        </div>
      </div>
    </div>
  );
}
